---
title: Async Suggestion Pipeline Architecture
description: Architecture of the real-time suggestion pipeline, covering trigger sources, dynamic cadence debouncing, dual-layer cancellation defense, concurrency invariants, and loading lifecycle guarantees.
type: architecture
status: active
tags:
  - suggestions
  - debouncing
  - concurrency
  - abort-controller
  - sequence-tagging
  - triple-gate
related_code:
  - src/pv-app.ts
  - src/macro-api-client.ts
last_verified: 2026-09-01
---

# Async Suggestion Pipeline Architecture

## 1. Context & Scope

In Project VOICE, real-time word and sentence suggestions powered by Gemini models are a core capability assisting users with severe speech and motor disabilities (e.g., ALS, cerebral palsy). Users interact with the app using high-friction assistive hardware such as eye-tracking cameras, switch access scanners, or specialized keypads where **keystroke costs are extremely high**.

As the user types, selects tones/emotions, switches languages, or converses with partners, the application orchestrates queries to the backend Gemini endpoint (`/run-macro`) to generate contextual suggestions.

This interaction introduces critical asynchronous concurrency challenges:
- **High Latency Variance**: Remote LLM inference round-trips fluctuate between ~150ms (word macros) and 3,000+ ms (complex sentence macros).
- **Out-of-Order Responses (Race Conditions)**: A faster subsequent request can resolve before a slower earlier request, causing stale suggestions to overwrite fresher UI state.
- **Assistive Scanner & Gaze Disruption**: If an outdated response clobbers suggestions just as the user activates a switch or gazes at a slot, unintended words are committed, causing severe correction overhead.
- **Resource & Quota Waste**: Firing unthrottled network requests on every keypress exhausts Gemini quota and creates disruptive UI flickering.

---

## 2. Architecture & Data Flow

The suggestion pipeline spans three distinct operational tiers: **Presentation & Orchestration** ([`src/pv-app.ts`](../../src/pv-app.ts)), **Transport & Cancellation** ([`src/macro-api-client.ts`](../../src/macro-api-client.ts)), and **Backend Services** (`/run-macro`):

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as pv-app.ts (Orchestrator)
    participant Client as MacroApiClient (Transport)
    participant Backend as /run-macro (Gemini)

    User->>App: Input Event (Typing / Emotion / Language)
    App->>App: Clear pending debounce timer & abort active network fetch
    App->>App: Increment suggestionRequestId (seq = N)

    opt Gate 1: Synchronous Fast-Path (Blank Input or Cache Hit)
        App->>App: Render cached suggestions (or clear) & reset isLoading
    end

    Note over App: Debounce Path: Compute cadence delay (0ms / 150ms / 300ms)
    Note over App: Wait for debounce timer...

    alt Gate 2 Check: Timer fires & seq == suggestionRequestId
        App->>App: Set isLoading = true, inFlightRequests++
        App->>Client: fetchSuggestions(text, context)

        par Parallel Remote Transport
            Client->>Backend: POST /run-macro (sentenceMacroId)
        and
            Client->>Backend: POST /run-macro (wordMacroId)
        end

        Backend-->>Client: Macro candidate responses
        Client-->>App: Return [sentences, words] (or null if aborted)

        App->>App: finally: inFlightRequests--, reset isLoading if 0

        alt Gate 3 Check: seq == suggestionRequestId
            App->>App: Format & render suggestions (sentences + words)
        else Stale or Aborted Result (seq != suggestionRequestId)
            App->>App: Discard result silently (no UI update)
        end
    else Superseded: New input arrived during debounce delay
        App->>App: Suppress obsolete fetch (no network call, no spinner)
    end
```

### Pipeline Lifecycle & Data Flow

1. **Event Invalidation & Fast-Path (Gate 1)**:
   Every invocation synchronously clears existing timers, calls `MacroApiClient.abortFetch()` to cancel in-flight HTTP streams, and increments `suggestionRequestId`. If input is blank with no conversation history, it immediately clears candidate lists. If cached initial suggestions exist for the language, it renders them immediately and resets `isLoading = false` without touching the network.
2. **Dynamic Cadence Debounce (Gate 2)**:
   If remote generation is needed, typing cadence is evaluated to set delay (0ms, 150ms, or 300ms). When the timer expires, Gate 2 validates `requestId === this.suggestionRequestId`. If the user typed again during the delay, the expired callback exits immediately without setting loading flags or sending requests.
3. **Parallel Transport Execution**:
   Once Gate 2 passes, `inFlightRequests` is incremented and `MacroApiClient.fetchSuggestions()` initiates concurrent `POST /run-macro` calls for words and sentences using `Promise.all`.
4. **Settlement & Consistency Verification (Gate 3)**:
   In the `finally` block, `inFlightRequests` is decremented and `isLoading` is restored to `false` when in-flight queries drop to zero. Gate 3 then verifies `requestId === this.suggestionRequestId`. Stale or aborted responses (`null`) are discarded, while valid responses update `sentences` and `words` in the UI.

---

## 3. Trigger Sources & Context Matrix

The pipeline orchestrator in [`src/pv-app.ts`](../../src/pv-app.ts) (`updateSuggestions()`) handles both active event triggers and passive contextual state:

### Active Event Triggers

| Trigger Source | UI / Subsystem Origin | Pipeline Behavior |
|---|---|---|
| **Text Typing & Deletion** | `pv-textarea-wrapper` (`@text-update`) | Evaluates typing cadence, splits context via `splitLastFewSentencesForLLM`, and schedules debounced fetch. |
| **Emotion / Tone Change** | `pv-sentence-type-selector` (`onSentenceTypeSelected`) | Passes updated `sentenceEmotion` to tailor suggestion tone without modifying current text. |
| **Language Switch** | Language selector (`switchLanguage`) | Updates language code and prompt template, clearing or restoring language-specific initial cache. |
| **Keyboard Layout Change** | Keyboard toggle (`onKeyboardChangeClick`) | Refreshes suggestions for the current input context under the new layout. |

### Contextual Inputs Ingested

- **Input Text**: Split into preceding sentence context and active trailing fragment (`splitLastFewSentencesForLLM`).
- **Partner Speech & Conversation History**: Background conversation turns captured passively from microphone streaming (`SpeechRecognition.onresult`, `continuous = true`, `interimResults = false`) and formatted via `formatConversationHistory`.
- **Persona & Emotion**: Configured assistant persona and user-selected emotional tone.
- **User Memory**: Long-term conversational memory snippets when enabled.

---

## 4. Concurrency Invariants & Dual-Layer Defense

To eliminate out-of-order race conditions, debounce overlap, and cache inversion, the suggestion pipeline enforces a dual-layer defense model and a triple-gate validation sequence.

### 4.1 Synergistic Dual-Layer Defense Matrix

Cancellation and consistency operate in two distinct layers:

| Defense Layer | Core Mechanism | Primary Responsibility | Failure Boundaries & Blind Spots |
|---|---|---|---|
| **Layer 1: Transport & Network** | `AbortController` (`fetchAbortController`) | **Resource & Quota Efficiency**: Tear down HTTP socket streams and release backend Gemini inference resources as early as possible. | Cannot protect against the debounce window gap, post-settlement microtask interleaving, or synchronous cache inversion. |
| **Layer 2: View & Presentation** | `suggestionRequestId` + Triple-Gate Pipeline | **UI Consistency & State Invariants**: Enforces that only the latest user-intended result can mutate UI state. | Does not terminate in-flight network streaming by itself. |

Neither layer provides comprehensive race-condition elimination alone; together, they achieve both transport efficiency and presentation consistency.

### 4.2 Presentation Invariant & Triple-Gate Pipeline

Suggestion rendering is strictly governed by the sequence invariant:

> **Presentation Invariant**: A response is eligible to mutate UI state if and only if its dispatch ID matches the current sequence ID:
> `requestId === this.suggestionRequestId`

#### Triple-Gate Validation Structure

1. **Gate 1 (Synchronous Fast-Path & Cache Gate)**:
   Evaluated synchronously at call time (`pv-app.ts:808-834`). For blank input with cached initial suggestions, it verifies `requestId === this.suggestionRequestId`, renders cached candidates, and assigns `this.isLoading = false;` immediately.
2. **Gate 2 (Pre-Dispatch Debounce Gate)**:
   Evaluated when the debounce timer fires (`pv-app.ts:838`). Verifies `requestId === this.suggestionRequestId` *before* incrementing `inFlightRequests` or initiating remote fetch, preventing obsolete requests from consuming network bandwidth or triggering spinners.
   - **Dynamic Cadence Delay**: Delay is calculated via `delayBeforeFetchMs()` over a 1,000ms sliding window:
     - **Initial Keystroke (QPS = 1)**: **0ms delay**, returning immediate predictions for zero perceived initial latency.
     - **Moderate Cadence (QPS = 2)**: **150ms delay**.
     - **Burst Typing (QPS $\ge$ 3)**: **300ms delay**, coalescing rapid keystrokes to conserve backend quota and eliminate UI thrashing.
3. **Gate 3 (Post-Settlement Result Gate)**:
   Evaluated after API resolution (`pv-app.ts:891`). Discards responses if `!result || requestId !== this.suggestionRequestId`.
   - `MacroApiClient` intercepts `DOMException` (`AbortError`) when cancelled and returns `null`, preventing uncaught rejections or error notifications.

### 4.3 Loading State Lifecycle Guarantees

To completely eliminate "stuck spinner" anomalies and UI thrashing, the loading lifecycle is decoupled from gate discards:
- **Pre-Dispatch Gate 2 Isolation**: The Gate 2 check occurs *before* `this.inFlightRequests++`. Requests suppressed by subsequent typing bursts never increment the counter, preventing spinner flicker during typing.
- **Unconditional Cleanup in `finally`**: The `finally` block decrements `this.inFlightRequests` and resets `isLoading = false` (when counter reaches 0) *before* Gate 3 inspects the result. Regardless of whether an in-flight request succeeds, fails, aborts, or is dropped by Gate 3, loading indicators are restored.
- **Synchronous Fast-Path Reset**: Gate 1 explicitly resets `this.isLoading = false`, ensuring clearing text dismisses any prior loading indicators without awaiting pending microtasks.

---

## 5. Known Boundaries & Evolution Opportunities

The current implementation balances simplicity with low latency, but possesses two architectural boundaries:

1. **Shared Abort Contention**:
   - **Current Boundary**: Text suggestions and emoji generation share a single `fetchAbortController` on `MacroApiClient`. Requesting an emoji aborts an active suggestion query, and subsequent typing aborts pending emoji generation.
   - **Evolution**: Split `fetchAbortController` into dedicated instances (`suggestionAbortController` and `emojiAbortController`) to isolate feature lifetimes.
2. **Coupled Macro Latency (Head-of-Line Blocking)**:
   - **Current Boundary**: Sentence suggestions (~1.5s) and word completions (~150ms) are retrieved together via `Promise.all`, binding fast word completions to the latency of the slower sentence macro.
   - **Evolution**: Decouple word and sentence fetches into independent promises, allowing word chips to populate immediately while sentence cards stream or render upon later arrival.

---

## 6. Related Documents & Code

- **Application Orchestration**: [`src/pv-app.ts`](../../src/pv-app.ts)
- **Transport & Cancellation**: [`src/macro-api-client.ts`](../../src/macro-api-client.ts)
- **Documentation Router**: [`docs/INDEX.md`](../INDEX.md)
