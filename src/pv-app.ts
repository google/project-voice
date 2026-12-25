/**
 * Copyright 2024 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import '@material/web/progress/circular-progress.js';
import './macro-api-client.js';
import './pv-button.js';
import './pv-character-input.js';
import './pv-conversation-history.js';
import './pv-functions-bar.js';
import './pv-handle-button.js';
import './pv-setting-panel.js';
import './pv-snackbar.js';
import './pv-suggestion-stripe.js';
import './pv-textarea-wrapper.js';
import './pv-sentence-type-selector.js';

import {
  configureLocalization,
  LocaleModule,
  localized,
  msg,
  str,
} from '@lit/localize';
import {SignalWatcher} from '@lit-labs/signals';
import {diff_match_patch} from 'diff-match-patch';
import {html, LitElement} from 'lit';
import {customElement, property, query, queryAll} from 'lit/decorators.js';

import {AudioManager} from './audio-manager.js';
import {ConfigStorage} from './config-storage.js';
import {
  CONFIG_DEFAULT,
  LARGE_MARGIN_LINE_LIMIT,
} from './constants.js';
import {InputSource, InputSourceKind} from './input-history.js';
import {
  SMALL_KANA_TRIGGER,
  STEGANA,
  STEGANA_INVERT,
} from './keyboards/pv-fifty-key-keyboard.js';
import {LANGUAGES} from './language.js';
import {sourceLocale, targetLocales} from './locale-codes.js';
import * as jaModule from './locales/ja.js';
import {MacroApiClient} from './macro-api-client.js';
import {pvAppStyle} from './pv-app-css.js';
import type {CharacterSelectEvent} from './pv-expand-keypad.js';
import type {PvFunctionsBar} from './pv-functions-bar.js';
import {PvSentenceTypeSelectorElement} from './pv-sentence-type-selector.js';
import type {PvSettingPanel} from './pv-setting-panel.js';
import {PvSnackbar} from './pv-snackbar.js';
import {
  SentenceSuggestion,
  SentenceSuggestionSource,
  SuggestionSelectEvent,
} from './pv-suggestion-stripe.js';
import type {PvTextareaWrapper} from './pv-textarea-wrapper.js';
import {State} from './state.js';

declare global {
  interface Window {
    SpeechRecognition: typeof SpeechRecognition;
    webkitSpeechRecognition: typeof webkitSpeechRecognition;
  }
}

const URL_PARAMS = {
  SENTENCE_MACRO_ID: 'sentenceMacroId',
  WORD_MACRO_ID: 'wordMacroId',
} as const;

const MAX_EDIT_DIFF_LENGTH = 10;
const MESSAGE_HISTORY_LIMIT = 1024;
const MIN_SUGGESTION_LENGTH = 3;
const MODIFIABLE_TEXT_LENGTH = 10;
const MAX_SENTENCE_LENGTH_NICE_TO_LLM = 30;
const MAX_DIFFS = 10;

const {getLocale, setLocale} = configureLocalization({
  sourceLocale,
  targetLocales,
  loadLocale: async locale => {
    switch (locale) {
      case 'ja':
        return jaModule;
      default:
        return {} as LocaleModule;
    }
  },
});

// TODO: Consider more appropriately evaluated threshold.
const CONVERSATION_HISTORY_MAX_AGE_MS = 21600000; // 6 hours
const CONVERSATION_HISTORY_MAX_TURNS = 20;

/**
 * Gets the shared prefix among the given strings.
 * @param sentences A list of strings
 * @returns The shared prefix
 */
function getSharedPrefix(sentences: string[]) {
  if (sentences.length === 0) return '';
  const sentenceLengths = sentences.map(s => s.length);
  const minLength = Math.min(...sentenceLengths);
  for (let i = 0; i < minLength; i++) {
    if (new Set(sentences.map(s => s[i])).size !== 1) {
      return sentences[0].slice(0, i);
    }
  }
  return sentences[sentenceLengths.indexOf(minLength)];
}

/**
 * Normalizes the given sentence by:
 * - removing redundant spaces
 * - applying Unicode NFKC normalization to compose Dakuon and Handakuon characters.
 *
 * @param sentence An input sentence
 * @param isLastInputFromSuggestion When true, and if the last input char is a punctuation,
 *     remove a space before the punctuation if any
 * @returns The normalized sentence
 */
function normalize(sentence: string, isLastInputFromSuggestion?: boolean) {
  let result = sentence
    .replaceAll('゛', '\u3099')
    .replaceAll('゜', '\u309a')
    .normalize('NFKC')
    .replaceAll('\u3099', '゛')
    .replaceAll('\u309a', '゜')
    .replace(/^\s+/, '')
    .replace(/\s\s+/, ' ');
  if (isLastInputFromSuggestion) {
    result = result.replace(/ ([,.?!])$/, '$1');
  }
  return result;
}

/**
 * Splits the given string into sentences.
 * @param text The whole text.
 * @returns A list of sentences.
 */
function splitToSentences(text: string) {
  // TODO: Use more robust way to get the sentence that the user is editing.
  const delim = /([。？！]|[.?!] ) */;
  const result = [];
  let i = 0;
  while (i < text.length) {
    const match = delim.exec(text.substring(i));
    if (!match) {
      result.push(text.substring(i));
      break;
    }
    const endIndex = i + match.index + match[0].length;
    result.push(text.substring(i, endIndex));
    i = endIndex;
  }
  return result;
}

/**
 * Splits the last sentence from the given string.
 * @param text The whole text.
 * @returns A pair of the preceeding sentences and the last sentence.
 */
function splitLastSentence(text: string) {
  const sentences = splitToSentences(text);
  if (sentences.length === 0) {
    return ['', ''];
  }
  return [
    sentences.slice(0, sentences.length - 1).join(''),
    sentences[sentences.length - 1].trimEnd(),
  ];
}

/**
 * Splits the last few sentences to avoid sending too long text to LLM.
 * @param text The whole text.
 * @returns A pair of the preceeding sentences and the last sentences.
 */
function splitLastFewSentencesForLLM(text: string) {
  const sentences = splitToSentences(text);
  if (sentences.length === 0) {
    return ['', ''];
  }
  const sentenceLengths = sentences.map(s => s.length);
  let totalLength = 0;
  for (let i = sentenceLengths.length - 1; i >= 0; i--) {
    totalLength += sentenceLengths[i];
    if (totalLength >= MAX_SENTENCE_LENGTH_NICE_TO_LLM) {
      return [sentences.slice(0, i).join(''), sentences.slice(i).join('')];
    }
  }
  return ['', text];
}

/**
 * Returns the prefix of the given string which contains only chars that can
 * be input from keyboard.
 * @param text The input string.
 * @return The prefix string.
 */
function getUserInputPrefix(text: string) {
  const match = text.match(/^[A-Za-z あ-んー]*/u);
  return match ? match[0] : '';
}

/**
 * Heuristically removes unnecessary diffs from the new string.
 * @param text The original string.
 * @param newText The new string.
 * @return The new string changed more similar to the original string.
 */
function ignoreUnnecessaryDiffs(text: string, newText: string) {
  const diffMatchPatch = new diff_match_patch();
  const diffs: [number, string][] = diffMatchPatch.diff_main(text, newText);
  diffMatchPatch.diff_cleanupSemantic(diffs);
  if (diffs.length > MAX_DIFFS || diffs.every(diff => diff[0] !== 0)) {
    return newText;
  }
  let result = '';
  for (let i = 0; i < diffs.length; i++) {
    const [op, str] = diffs[i];
    if (result.length < text.length - MODIFIABLE_TEXT_LENGTH) {
      if (op === 0 || op === -1) {
        // Accept the original text.
        result += str;
        // Skip the next diff if it is an insertion just after deletion.
        if (i < diffs.length - 1 && op === -1 && diffs[i + 1][0] === 1) {
          i++;
        }
      }
    } else {
      if (op === 0 || op === 1) {
        // Accept the new text.
        result += str;
      }
    }
  }
  // If the result is identical to the original text, return the new text.
  if (result === text) {
    return newText;
  }
  return result;
}

/**
 * Decorator that plays a click sound when a method is called.
 */
function playClickSound() {
  return function (
    target: unknown,
    propertyKey: string,
    descriptor: PropertyDescriptor,
  ) {
    const originalMethod = descriptor.value;
    descriptor.value = function (this: PvAppElement, ...args: unknown[]) {
      if (this.state.enableEarcons) AudioManager.playClick();
      return originalMethod.apply(this, args);
    };
    return descriptor;
  };
}

/**
 * Format conversationHistory for prompt, stripping old messages.
 *
 * @param conversationHistory The conversation history to format.
 * @param minEpochMs The minimum timestamp (in milliseconds) for messages to be
 *   included.
 * @param maxTurns The maximum number of recent turns to include.
 * @returns The formatted conversationHistory in a string.
 */
function formatConversationHistory(
  conversationHistory: [number, string][],
  minEpochMs: number,
  maxTurns: number,
) {
  return conversationHistory
    .filter(([timeStamp]) => timeStamp >= minEpochMs)
    .slice(-maxTurns)
    .map(([, message]) => message)
    .join('\n');
}

@customElement('pv-app')
@localized()
export class PvAppElement extends SignalWatcher(LitElement) {
  private apiClient: MacroApiClient;
  private stateInternal: State;

  // Persistent speech recognition instance for always-on mode
  private speechRecognition?: SpeechRecognition;
  private isSpeechRecognitionActive = false;

  constructor(
    state: State | null = null,
    apiClient: MacroApiClient | null = null,
  ) {
    super();
    this.stateInternal = state ?? new State();
    this.apiClient = apiClient ?? new MacroApiClient();
  }

  get state(): State {
    return this.stateInternal;
  }

  @property({type: Array})
  suggestions: SentenceSuggestion[] = [];

  @property({type: Array})
  words: string[] = [];

  private cachedInitialSuggestionsByLanguage: Map<
    string,
    {
      suggestions: SentenceSuggestion[];
      historyKey: string;
      memoryKey: string;
    }
  > = new Map();

  @property()
  isLoading = false;

  @query('pv-textarea-wrapper')
  private textField?: PvTextareaWrapper;

  @query('pv-functions-bar')
  functionsBar?: PvFunctionsBar;

  @query('pv-setting-panel')
  private settingPanel?: PvSettingPanel;

  @property({type: String, attribute: 'feature-locale'})
  locale = '';

  private localePromise?: Promise<void>;

  private updateLocale(): Promise<void> {
    const targetLocale =
      this.locale ||
      (this.stateInternal.lang.code.startsWith('ja') ? 'ja' : 'en');
    try {
      this.localePromise = setLocale(targetLocale);
    } catch (e) {
      console.error(
        `Invalid or unsupported locale "${targetLocale}", falling back to sourceLocale`,
        e,
      );
      this.localePromise = setLocale(sourceLocale);
    }
    return this.localePromise;
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    const result = await super.getUpdateComplete();
    await this.localePromise;
    await super.getUpdateComplete();
    return result;
  }

  @property({type: String, attribute: 'feature-sentence-macro-id'})
  private sentenceMacroId: string | null = null;

  @property({type: String, attribute: 'feature-languages'})
  languageLabels = 'japaneseWithSingleRowKeyboard,englishWithSingleRowKeyboard';

  private languageIndex = 0;
  private keyboardIndex = 0;

  @query('.language-name')
  private languageName?: HTMLElement;

  @property({type: Array})
  conversationHistory: [number, string][] = [];

  @property({type: Array})
  emotions: {emoji: string; prompt: string; label?: string}[] = [];

  @property({type: String, attribute: 'feature-storage-domain'})
  private featureStorageDomain = 'com.google.pv';

  @property({type: Boolean, attribute: 'feature-enable-speech-input'})
  private featureEnableSpeechInput = false;

  @property({type: Boolean, attribute: 'feature-enable-sentence-emotion'})
  private featureEnableSentenceEmotion = false;

  @query('pv-sentence-type-selector')
  private sentenceTypeSelector?: PvSentenceTypeSelectorElement;

  @queryAll('[emotion]')
  private sentenceEmotionButtons?: HTMLElement[];

  @query('pv-snackbar')
  snackbar?: PvSnackbar;

  static styles = pvAppStyle;

  connectedCallback() {
    super.connectedCallback();

    this.stateInternal.setStorage(
      new ConfigStorage(this.featureStorageDomain, CONFIG_DEFAULT),
    );

    this.stateInternal.features = {
      languages: this.languageLabels.split(','),
      sentenceMacroId: this.sentenceMacroId,
      wordMacroId: null,
      featureEnableSpeechInput: this.featureEnableSpeechInput,
      featureEnableSentenceEmotion: this.featureEnableSentenceEmotion,
    };

    if (this.stateInternal.checkedLanguages.length === 0) {
      this.stateInternal.checkedLanguages =
        this.stateInternal.features.languages;
    }
    this.stateInternal.lang = LANGUAGES[this.stateInternal.checkedLanguages[0]];
    this.updateLocale();
    this.stateInternal.keyboard =
      this.stateInternal.lang.keyboards[this.keyboardIndex];

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has(URL_PARAMS.SENTENCE_MACRO_ID)) {
      this.stateInternal.features.sentenceMacroId = urlParams.get(
        URL_PARAMS.SENTENCE_MACRO_ID,
      );
    }
    if (urlParams.has(URL_PARAMS.WORD_MACRO_ID)) {
      this.stateInternal.features.wordMacroId = urlParams.get(
        URL_PARAMS.WORD_MACRO_ID,
      );
    }

    // Initialize initial phrases for the current language
    this.stateInternal.updateInitialPhrasesForCurrentLanguage();

    this.emotions = this.stateInternal.lang.emotions;
  }

  updated(changedProps: Map<string, unknown>) {
    super.updated?.(changedProps);
    if (changedProps.has('locale')) {
      this.updateLocale();
    }
    // Always-on speech recognition effect
    if (
      this.state.features.featureEnableSpeechInput &&
      this.state.isMicrophoneOn
    ) {
      this.startSpeechRecognition();
    } else {
      this.stopSpeechRecognition();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.stopSpeechRecognition();
  }

  private startSpeechRecognition() {
    if (this.isSpeechRecognitionActive) return;
    const SpeechRecognitionCtor =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;
    this.speechRecognition = new SpeechRecognitionCtor();
    if (!this.speechRecognition) {
      return;
    }
    this.speechRecognition.lang = this.state.lang.code;
    this.speechRecognition.continuous = true;
    this.speechRecognition.interimResults = false;
    this.speechRecognition.onresult = (event: SpeechRecognitionEvent) => {
      const lastResult = event.results[event.results.length - 1];
      if (lastResult && lastResult.isFinal && lastResult[0]) {
        const recognizedText = lastResult[0].transcript.trim();
        if (recognizedText) {
          this.conversationHistory = [
            ...this.conversationHistory,
            [Date.now(), `PartnerInput: ${recognizedText}`],
          ];
          this.state.lastInputSpeech = recognizedText;
          if (this.snackbar?.labelText !== undefined) {
            this.snackbar.labelText = recognizedText;
            this.snackbar.show();
          }
        }
      }
    };
    this.speechRecognition.onerror = () => {
      // Optionally handle errors (network, no-speech, etc)
      // For robustness, try to restart on recoverable errors
      this.stopSpeechRecognition();
      if (
        this.state.features.featureEnableSpeechInput &&
        this.state.isMicrophoneOn
      ) {
        setTimeout(() => this.startSpeechRecognition(), 1000);
      }
    };
    this.speechRecognition.onend = () => {
      this.isSpeechRecognitionActive = false;
      // Once the speech recognition ends, restart it if the conversation mode is enabled
      // and the microphone is on.
      // This allows the app to continuously listen for speech input, until the user
      // explicitly turns off the microphone or disables conversation mode.
      if (
        this.state.features.featureEnableSpeechInput &&
        this.state.isMicrophoneOn
      ) {
        this.startSpeechRecognition();
      }
    };
    this.speechRecognition.start();
    this.isSpeechRecognitionActive = true;
  }

  private stopSpeechRecognition() {
    if (this.speechRecognition) {
      this.speechRecognition.onresult = null;
      this.speechRecognition.onerror = null;
      this.speechRecognition.onend = null;
      this.speechRecognition.stop();
      this.speechRecognition = undefined;
    }
    this.isSpeechRecognitionActive = false;
  }

  private isBlank() {
    return this.textField
      ? this.textField.value === ''
      : this.stateInternal.text === '';
  }

  private updateConversationHistory() {
    const newMessage = `UserOutput: ${this.state.lastOutputSpeech}`;
    this.conversationHistory = [
      ...this.conversationHistory,
      [Date.now(), newMessage],
    ];
  }

  private prevSentenceCount = 0;

  private updateMessageHistory(sources: InputSource[]) {
    if (sources.length === 0) {
      return;
    }
    const sentences = splitToSentences(this.state.text);
    const sentenceCountChanged = this.prevSentenceCount !== sentences.length;
    this.prevSentenceCount = sentences.length;
    const currentSentence =
      sentences.length === 0 ? '' : sentences[sentences.length - 1].trimEnd();
    const now = Date.now();
    let newMessageHistory = [...this.state.messageHistory];
    if (newMessageHistory.length === 0) {
      newMessageHistory.push([
        currentSentence,
        getUserInputPrefix(currentSentence),
        now,
      ]);
      this.state.messageHistory = newMessageHistory;
      return;
    }
    const [lastSentence, lastPrefix] =
      newMessageHistory[newMessageHistory.length - 1];
    const currentPrefix = getUserInputPrefix(currentSentence);
    let prefix = '';
    if (
      !sentenceCountChanged &&
      (sources[0].kind === InputSourceKind.SENTENCE_HISTORY ||
        sources[0].kind === InputSourceKind.SUGGESTED_SENTENCE ||
        sources[0].kind === InputSourceKind.SUGGESTED_WORD ||
        // Note: Converting "おちや" to "おちゃ" doesn't satisfy the following
        // conditions. So the new history entry is created.
        (currentSentence.length > 0 &&
          (lastSentence.startsWith(currentSentence) ||
            (currentSentence.startsWith(lastSentence) &&
              lastSentence.length - currentSentence.length <
                MAX_EDIT_DIFF_LENGTH))))
    ) {
      // Update the last sentence in history because the user is still editing
      // it.
      newMessageHistory.pop();
      // When "おちゃ" is converted to "お茶", the prefix remains "おちゃ".
      // When "おちゃ" is edited to "おち", the prefix is updated to "おち".
      prefix =
        currentPrefix.length < lastPrefix.length &&
        !lastPrefix.startsWith(currentSentence)
          ? lastPrefix
          : currentPrefix;
    } else {
      prefix = currentPrefix;
    }
    newMessageHistory.forEach(([sentence, oldPrefix]) => {
      // Keep longer prefix if exists.
      if (sentence === currentSentence && oldPrefix.startsWith(prefix)) {
        prefix = oldPrefix;
      }
    });
    newMessageHistory = newMessageHistory.filter(
      ([sentence]) => sentence !== currentSentence,
    );
    newMessageHistory.push([currentSentence, prefix, now]);
    newMessageHistory.slice(-MESSAGE_HISTORY_LIMIT);
    this.state.messageHistory = newMessageHistory;
  }

  // Experimental implementation of searching suggestions from history.
  private searchSuggestionsFromMessageHistory() {
    const [preceedingSentences, currentSentence] = splitLastSentence(
      this.state.text,
    );
    if (!currentSentence) {
      return null;
    }
    const candidates = this.state.messageHistory.filter(
      ([sentence, prefix]) => {
        return (
          sentence.length >= MIN_SUGGESTION_LENGTH &&
          sentence !== currentSentence &&
          (prefix.startsWith(currentSentence) ||
            sentence.startsWith(currentSentence))
        );
      },
    );
    if (candidates.length === 0) {
      return null;
    }
    return preceedingSentences + candidates[candidates.length - 1][0];
  }

  private updateSentences(suggestions: SentenceSuggestion[]) {
    if (!this.stateInternal.sentenceSmallMargin) {
      suggestions = suggestions.slice(0, LARGE_MARGIN_LINE_LIMIT);
    }
    this.suggestions = suggestions.map(s => {
      s.value = normalize(s.value);
      return s;
    });
  }

  private updateWords(words: string[]) {
    this.words = words.map(w => normalize(w));
  }

  private timeoutId: number | undefined;
  private inFlightRequests = 0;
  private suggestionRequestId = 0;

  private prevCallsMs: number[] = [];

  /**
   * Returns delay in ms before calling fetchSuggestions() depending on recent
   * qps of updateSuggestions(). Returns 0 when qps = 1.
   */
  private delayBeforeFetchMs() {
    return Math.min(150 * (this.prevCallsMs.length - 1), 300);
  }

  updateSuggestions() {
    window.clearTimeout(this.timeoutId);
    const requestId = ++this.suggestionRequestId;
    this.apiClient.abortFetch();

    const now = Date.now();
    this.prevCallsMs.push(now);
    this.prevCallsMs = this.prevCallsMs.filter(item => item > now - 1000);

    const historyKey = formatConversationHistory(
      this.conversationHistory,
      Date.now() - CONVERSATION_HISTORY_MAX_AGE_MS,
      CONVERSATION_HISTORY_MAX_TURNS,
    );
    let memoryKey = '';
    const hasHistoryOrMemory = historyKey.length > 0 || memoryKey.length > 0;
    const isBlankAtCall = this.isBlank();
    const languageKey = this.stateInternal.lang.promptName;

    if (isBlankAtCall) {
      if (!hasHistoryOrMemory) {
        this.isLoading = false;
        this.suggestions = [];
        this.words = [];
        return;
      }

      // Check cache
      const cacheEntry =
        this.cachedInitialSuggestionsByLanguage.get(languageKey);
      if (
        cacheEntry &&
        cacheEntry.historyKey === historyKey &&
        cacheEntry.memoryKey === memoryKey
      ) {
        // Gate 1: Check cache validity against latest sequence ID.
        if (requestId !== this.suggestionRequestId) {
          return;
        }
        this.isLoading = false;
        this.suggestions = cacheEntry.suggestions;
        this.words = [];
        this.requestUpdate();
        return;
      }
    }

    this.timeoutId = window.setTimeout(async () => {
      // Gate 2: Pre-dispatch check (has user typed while debounce timer was ticking?)
      if (requestId !== this.suggestionRequestId) {
        return;
      }
      this.inFlightRequests++;
      this.isLoading = true;
      const [firstHalf, secondHalf] = splitLastFewSentencesForLLM(
        this.stateInternal.text,
      );

      const sentenceMacroId =
        this.state.features.sentenceMacroId ??
        this.stateInternal.sentenceMacroId;
      const wordMacroId =
        this.state.features.wordMacroId ?? this.stateInternal.wordMacroId;

      if (!sentenceMacroId || !wordMacroId) {
        console.error(
          'Macro IDs are not properly configured. Please check src/constants.ts or src/language.ts.',
          this.state.aiConfig,
          sentenceMacroId,
          wordMacroId,
        );
      }

      let result: [string[], string[]] | null = null;
      try {
        result = await this.apiClient.fetchSuggestions(
          secondHalf,
          this.stateInternal.lang.promptName,
          this.stateInternal.model,
          {
            sentenceMacroId,
            wordMacroId,
            persona: this.stateInternal.persona,
            lastInputSpeech: this.state.lastInputSpeech,
            lastOutputSpeech: this.state.lastOutputSpeech,
            conversationHistory: historyKey,
            sentenceEmotion: this.state.emotion,
          },
        );
      } catch (error) {
        console.error('API client fetchSuggestions failed.', error);
      } finally {
        this.inFlightRequests--;
        if (this.inFlightRequests === 0) {
          this.isLoading = false;
        }
      }

      // Gate 3: Final settlement check (discard stale out-of-order responses)
      if (!result || requestId !== this.suggestionRequestId) {
        return;
      }
      const [sentenceValues, words] = result;
      const sentences = sentenceValues.map(
        s =>
          new SentenceSuggestion(
            SentenceSuggestionSource.LLM,
            firstHalf + ignoreUnnecessaryDiffs(secondHalf, s),
          ),
      );
      this.updateSentences(sentences);
      this.updateWords(words);

      if (isBlankAtCall) {
        this.cachedInitialSuggestionsByLanguage.set(languageKey, {
          suggestions: sentences,
          historyKey: historyKey,
          memoryKey: memoryKey,
        });
      }

      this.requestUpdate();
    }, this.delayBeforeFetchMs());
  }

  /**
   * Composes a sentence updated based on the incoming character.
   * @param currentSentence The current sentence to update.
   * @param incomingCharacter The character to append or a control character.
   * @returns The updated sentence after processing the incoming character.
   */
  static composeUpdatedSentence(
    currentSentence: string,
    incomingCharacter: string,
  ) {
    if (incomingCharacter === SMALL_KANA_TRIGGER) {
      const lastCharacter = currentSentence.slice(-1)[0];
      if ([...STEGANA.keys()].includes(lastCharacter)) {
        return currentSentence.slice(0, -1) + STEGANA.get(lastCharacter);
      } else if ([...STEGANA_INVERT.keys()].includes(lastCharacter)) {
        return currentSentence.slice(0, -1) + STEGANA_INVERT.get(lastCharacter);
      } else {
        return currentSentence;
      }
    }
    return currentSentence + incomingCharacter;
  }

  @playClickSound()
  private onCharacterSelect(e: CharacterSelectEvent) {
    if (!this.textField) return;
    const normalized = normalize(
      PvAppElement.composeUpdatedSentence(this.textField.value, e.detail),
      this.textField.isLastInputSuggested(),
    );
    this.textField.setTextFieldValue(normalized, [InputSource.CHARACTER]);
  }

  @playClickSound()
  private onSuggestionSelect(e: SuggestionSelectEvent) {
    const [value, index, source] = e.detail;
    const kind =
      source === SentenceSuggestionSource.HISTORY
        ? InputSourceKind.SENTENCE_HISTORY
        : InputSourceKind.SUGGESTED_SENTENCE;
    this.textField?.setTextFieldValue(value, [{kind, index}]);
  }

  @playClickSound()
  private onSuggestedWordClick(word: string) {
    const text = this.textField?.value ?? '';
    const concat = this.stateInternal.lang.appendWord(text, word);
    const normalized = normalize(concat);
    this.textField?.setTextFieldValue(normalized, [InputSource.SUGGESTED_WORD]);
  }

  @playClickSound()
  private onSentenceTypeSelected(e: Event) {
    this.state.emotion = (
      e.composedPath()[0] as PvSentenceTypeSelectorElement
    ).selected;
    this.updateSuggestions();
  }

  @playClickSound()
  private onSettingClick() {
    this.settingPanel!.show();
  }

  @playClickSound()
  private onUndoClick() {
    this.textField?.textUndo();
  }

  @playClickSound()
  private onBackspaceClick() {
    this.textField?.textBackspace();
  }

  @playClickSound()
  private onDeleteClick() {
    this.textField?.textDelete();
    if (this.sentenceEmotionButtons) {
      this.sentenceEmotionButtons.forEach(button => {
        button.removeAttribute('active');
      });
    }
  }

  private switchLanguage() {
    this.state.lang =
      LANGUAGES[this.state.checkedLanguages[this.languageIndex]];
    this.updateLocale();
    this.keyboardIndex = 0;
    this.state.keyboard = this.state.lang.keyboards[this.keyboardIndex];
    this.emotions = this.stateInternal.lang.emotions;
    this.state.emotion = '';
    if (this.sentenceTypeSelector) {
      this.sentenceTypeSelector.selected = '';
    }
    // Update initial phrases for the new language
    this.state.updateInitialPhrasesForCurrentLanguage();
    this.updateSuggestions();
    if (this.languageName) {
      this.languageName.setAttribute('active', 'true');
      setTimeout(() => {
        this.languageName?.removeAttribute('active');
      }, 750);
    }
  }

  @playClickSound()
  private onLanguageChangeClick() {
    this.languageIndex =
      (this.languageIndex + 1) % this.state.checkedLanguages.length;
    this.switchLanguage();
  }

  @playClickSound()
  private onKeyboardChangeClick() {
    this.keyboardIndex =
      (this.keyboardIndex + 1) % this.state.lang.keyboards.length;
    this.state.keyboard = this.state.lang.keyboards[this.keyboardIndex];
    this.updateSuggestions();
  }

  @playClickSound()
  private onContentCopyClick() {
    this.textField?.contentCopy();
  }

  @playClickSound()
  private onKeypadHandlerClick() {}

  onSnackbarClose() {
    // Do not clear textfield when the user input anything.
    if (this.state.text !== '') {
      return;
    }
    this.textField?.setTextFieldValue('', [InputSource.SNACK_BAR]);
    this.textField?.setPlaceholder(this.state.lastInputSpeech);
  }

  onTtsEnd() {
    if (!this.state.features.featureEnableSpeechInput) {
      return;
    }
    this.state.lastInputSpeech = '';
    const recognition = new (window.SpeechRecognition ||
      webkitSpeechRecognition)();
    recognition.lang = this.state.lang.code;
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      this.state.lastInputSpeech = event.results[0][0].transcript;
      if (this.conversationHistory.length === 0) return;
      const lastTurn = this.conversationHistory.slice(-1)[0];
      this.conversationHistory = [
        ...this.conversationHistory.slice(0, -1),
        [
          lastTurn[0],
          `${lastTurn[1]}, PartnerInput: ${this.state.lastInputSpeech}`,
        ],
      ];
      this.snackbar!.labelText = this.state.lastInputSpeech;
      this.snackbar!.show();
    };
    recognition.start();
  }

  // TODO: Call this event handler whenever the dialog is closed.
  private onOkClick() {
    const index = this.state.checkedLanguages.findIndex(
      label => LANGUAGES[label] === this.state.lang,
    );
    if (index === -1) {
      this.languageIndex = 0;
      this.switchLanguage();
    }
  }

  protected render() {
    const words = this.isBlank()
      ? this.stateInternal.initialPhrases
      : this.words;
    const bodyOfWordSuggestions = words.map(word =>
      !word
        ? ''
        : html`
            <li>
              <pv-button
                label="${word}"
                rounded
                @click="${() => this.onSuggestedWordClick(word)}"
              ></pv-button>
            </li>
          `,
    );

    const bodyOfSentenceSuggestions = this.suggestions.map(suggestion => {
      const text = this.textField?.value ? normalize(this.textField.value) : '';
      const sharedOffset = getSharedPrefix([suggestion.value, text]);
      return html` <li
        class="${this.stateInternal.sentenceSmallMargin ? 'tight' : ''}"
      >
        <pv-suggestion-stripe
          .state=${this.stateInternal}
          .offset="${sharedOffset}"
          .suggestion="${suggestion}"
          @select="${this.onSuggestionSelect}"
        ></pv-suggestion-stripe>
      </li>`;
    });

    return html`
      <div class="container">
        <pv-functions-bar
          .state=${this.stateInternal}
          @undo-click=${this.onUndoClick}
          @backspace-click=${this.onBackspaceClick}
          @delete-click=${this.onDeleteClick}

          @language-change-click=${this.onLanguageChangeClick}
          @keyboard-change-click=${this.onKeyboardChangeClick}
          @content-copy-click=${this.onContentCopyClick}
          @setting-click=${this.onSettingClick}
          @snackbar-close=${this.onSnackbarClose}
          @output-speech-click=${this.updateConversationHistory}
          @tts-end=${this.onTtsEnd}

        ></pv-functions-bar>
        <div class="main">
          ${
            // TODO: Flash Lite uses older templates that don't support sentenceEmotion.
            // Remove this condition once prompt templates are updated and unified.
            this.state.features.featureEnableSentenceEmotion &&
            this.state.aiConfig !== 'gemini_3_1_flash_lite'
              ? html`
                  <pv-sentence-type-selector
                    .sentenceTypes=${this.emotions}
                    @select=${this.onSentenceTypeSelected}
                  ></pv-sentence-type-selector>
                `
              : ''
          }
          <div class="keypad">
            <div class="input-row">
              <pv-character-input
                .state=${this.stateInternal}
                @character-select=${this.onCharacterSelect}
                @keypad-handler-click=${this.onKeypadHandlerClick}
              ></pv-character-input>

            </div>
            <div class="suggestions">
              <ul class="word-suggestions">
                ${bodyOfWordSuggestions}
              </ul>
              <ul class="sentence-suggestions">
                ${bodyOfSentenceSuggestions}
              </ul>

              <div class="loader ${this.isLoading ? 'loading' : ''}">
                <md-circular-progress indeterminate></md-circular-progress>
              </div>
            </div>
          </div>
          <div>
            <pv-textarea-wrapper
              .state=${this.stateInternal}
              @text-update=${(e: CustomEvent) => {
                this.updateSuggestions();
                this.updateMessageHistory(e.detail.sources);
              }}
            ></pv-textarea-wrapper>
          </div>
          <div class="language-name">${this.stateInternal.lang.render()}</div>
        </div>
        ${this.state.features.featureEnableSpeechInput
          ? html`<pv-handle-button
              class="conversation-history-opener"
              aria-label="${msg(str`Open and close conversation`)}"
              .closed=${!this.state.enableConversationMode}
              @click=${() => {
                this.state.enableConversationMode =
                  !this.state.enableConversationMode;
              }}
            ></pv-handle-button>`
          : ''}
        ${this.state.features.featureEnableSpeechInput &&
        this.state.enableConversationMode
          ? html`<div class="conversation-history-container">
              <pv-conversation-history
                .history=${this.conversationHistory}
                @close=${() => (this.state.enableConversationMode = false)}
              ></pv-conversation-history>
            </div>`
          : ''}
      </div>

      <pv-snackbar @closed=${this.onSnackbarClose}></pv-snackbar>
      <pv-setting-panel
        .state=${this.stateInternal}
        @ok-click=${this.onOkClick}
      ></pv-setting-panel>
    `;
  }
}

export const TEST_ONLY = {
  formatConversationHistory,
  getSharedPrefix,
  getUserInputPrefix,
  ignoreUnnecessaryDiffs,
  normalize,
  PvAppElement,
  splitLastFewSentencesForLLM,
  splitLastSentence,
  splitToSentences,
  getLocale,
};
