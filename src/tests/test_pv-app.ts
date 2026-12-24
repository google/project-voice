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

import {ConfigStorage} from '../config-storage.js';
import {CONFIG_DEFAULT} from '../constants.js';
import {LANGUAGES} from '../language.js';
import {MacroApiClient} from '../macro-api-client.js';
import {TEST_ONLY} from '../pv-app.js';
import {State} from '../state.js';
import {TEST_CONFIG} from './test_config-storage.js';

describe('USA App', () => {
  describe('getSharedPrefix', () => {
    it('should return a blank string if a blank array is given.', () => {
      const result = TEST_ONLY.getSharedPrefix([]);
      expect(result).toEqual('');
    });

    it('should extract the shared prefix', () => {
      const result = TEST_ONLY.getSharedPrefix([
        'hello',
        'helmet',
        'hello goodbye',
      ]);
      expect(result).toEqual('hel');
    });

    it('should return the whole string if included by others.', () => {
      const result = TEST_ONLY.getSharedPrefix([
        'hello ',
        'hello world',
        'hello goodbye',
      ]);
      expect(result).toEqual('hello ');
    });
  });

  describe('normalize', () => {
    it('should keep trailing spaces', () => {
      const result = TEST_ONLY.normalize('hello ');
      expect(result).toEqual('hello ');
    });

    it('should remove leading spaces.', () => {
      const result = TEST_ONLY.normalize(' hello');
      expect(result).toEqual('hello');
    });

    it('should remove redundant spaces.', () => {
      const result = TEST_ONLY.normalize('hello  world');
      expect(result).toEqual('hello world');
    });

    it('should compose Dakuon and Handakuon charactors.', () => {
      const result = TEST_ONLY.normalize('ハ゜ンくた゛さい');
      expect(result).toEqual('パンください');
    });

    it('should keep Dakuten and Handakuten separate when they should be separate.', () => {
      const result = TEST_ONLY.normalize('た゜あ゛');
      expect(result).toEqual('た゜あ゛');
    });
  });

  describe('splitLastSentence', () => {
    it('should split the last sentence with punctulation from a text', () => {
      const result = TEST_ONLY.splitLastSentence(
        'Hello world. This is a test. How are you?',
      );
      expect(result).toEqual(['Hello world. This is a test. ', 'How are you?']);
    });

    it('should split the last sentence with punctulation from a Japanese text', () => {
      const result = TEST_ONLY.splitLastSentence(
        'おはようございます。これはテストです！',
      );
      expect(result).toEqual(['おはようございます。', 'これはテストです！']);
    });

    it('should split an empty string if no sentence is present', () => {
      const result = TEST_ONLY.splitLastSentence('');
      expect(result).toEqual(['', '']);
    });

    it('should handle text with no punctuation', () => {
      const result = TEST_ONLY.splitLastSentence('こんにちは！これはテ');
      expect(result).toEqual(['こんにちは！', 'これはテ']);
    });

    it('should handle text ends with spaces', () => {
      const result = TEST_ONLY.splitLastSentence('こんにちは！  これ  ');
      expect(result).toEqual(['こんにちは！  ', 'これ']);
    });
  });

  describe('splitToSentences', () => {
    it('should split the text to sentences with punctulations', () => {
      const result = TEST_ONLY.splitToSentences(
        'Hello world. This is a test. How are you?',
      );
      expect(result).toEqual([
        'Hello world. ',
        'This is a test. ',
        'How are you?',
      ]);
    });

    it('should split the Japanese text to sentence with punctulations', () => {
      const result = TEST_ONLY.splitToSentences(
        'おはようございます。これはテストです！',
      );
      expect(result).toEqual(['おはようございます。', 'これはテストです！']);
    });

    it('should split an empty string if no sentence is present', () => {
      const result = TEST_ONLY.splitToSentences('');
      expect(result).toEqual([]);
    });

    it('should handle text with no punctuation', () => {
      const result = TEST_ONLY.splitToSentences('こんにちは！これはテ');
      expect(result).toEqual(['こんにちは！', 'これはテ']);
    });

    it('should handle text ends with spaces', () => {
      const result = TEST_ONLY.splitToSentences('こんにちは！  これ  ');
      expect(result).toEqual(['こんにちは！  ', 'これ  ']);
    });

    it('should not split at preceeding period', () => {
      const result = TEST_ONLY.splitToSentences(
        'Oops! Please install .NET components.',
      );
      expect(result).toEqual(['Oops! ', 'Please install .NET components.']);
    });
  });

  describe('splitLastFewSentencesForLLM', () => {
    it('should not split short text', () => {
      const result = TEST_ONLY.splitLastFewSentencesForLLM(
        'Hello world. This is a test. How are you?',
      );
      expect(result).toEqual(['', 'Hello world. This is a test. How are you?']);
    });

    it('should not split short text', () => {
      const result = TEST_ONLY.splitLastFewSentencesForLLM(
        'おはようございます。これはテストです！',
      );
      expect(result).toEqual(['', 'おはようございます。これはテストです！']);
    });

    it('should not split short text', () => {
      const result =
        TEST_ONLY.splitLastFewSentencesForLLM(
          'あああぁぁぁ。。。それは残念ですね。',
        );
      expect(result).toEqual(['', 'あああぁぁぁ。。。それは残念ですね。']);
    });

    it('should split text longer than the threshold which consists with several sentences', () => {
      const result = TEST_ONLY.splitLastFewSentencesForLLM(
        'Hello world. This is a test. How are you? I hope this message finds you well and ready for a day of exciting new experiences starting soon.',
      );
      expect(result).toEqual([
        'Hello world. This is a test. How are you? ',
        'I hope this message finds you well and ready for a day of exciting new experiences starting soon.',
      ]);
    });

    it('should split text longer than the threshold which consists with several sentences', () => {
      const result = TEST_ONLY.splitLastFewSentencesForLLM(
        'おはようございます。これはテストです!ご協力ありがとうございます。本日はよろしくお願いいたします。それでは始めましょう。',
      );
      expect(result).toEqual([
        'おはようございます。',
        'これはテストです!ご協力ありがとうございます。本日はよろしくお願いいたします。それでは始めましょう。',
      ]);
    });
  });

  describe('getUserInputPrefix', () => {
    it('should return the prefix consists of Hiragana for Japanese input', () => {
      const result = TEST_ONLY.getUserInputPrefix('あしたの天気は?');
      expect(result).toEqual('あしたの');
    });

    it('should return an empty string if the text starts with Kanji', () => {
      const result = TEST_ONLY.getUserInputPrefix('明日の天気は?');
      expect(result).toEqual('');
    });

    it('should return the prefix consists of alphabets for pinyin input', () => {
      const result = TEST_ONLY.getUserInputPrefix('wazai');
      expect(result).toEqual('wazai');
    });

    it('should return an empty string if an empty string is given', () => {
      const result = TEST_ONLY.getUserInputPrefix('');
      expect(result).toEqual('');
    });

    it('should return the prefix including spaces and long vowel marks', () => {
      const result = TEST_ONLY.getUserInputPrefix('あーる ぴーじー');
      expect(result).toEqual('あーる ぴーじー');
    });

    it('should stop at the first disallowed character (number)', () => {
      const result = TEST_ONLY.getUserInputPrefix('hello123world');
      expect(result).toEqual('hello');
    });

    it('should stop at the first disallowed character (Katakana)', () => {
      const result = TEST_ONLY.getUserInputPrefix('あいうエオ');
      expect(result).toEqual('あいう');
    });

    it('should stop at the first disallowed character (symbol)', () => {
      const result = TEST_ONLY.getUserInputPrefix('hello!world');
      expect(result).toEqual('hello');
    });

    it('should handle mixed allowed characters', () => {
      const result = TEST_ONLY.getUserInputPrefix('ABC あいう');
      expect(result).toEqual('ABC あいう');
    });
  });

  describe('ignoreUnnecessaryDiffs', () => {
    it('should ignore diffs at the beginning of a long sentence', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(
        'I enjoyed the trip to',
        'Fortunately, I enjoyed the trip to Paris.',
      );
      expect(result).toEqual('I enjoyed the trip to Paris.');
    });

    it('should accept diffs near the end of a sentence', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(
        '今日はいいてん',
        '今日はいい天気だ。',
      );
      expect(result).toEqual('今日はいい天気だ。');
    });

    it('should ignore more diffs at the beginning of a long sentence', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(
        'The weather forecast indicates',
        'As far as I can tell, the weather forecast indicates clear skies.',
      );
      expect(result).toEqual('The weather forecast indicates clear skies.');
    });

    it('should accept diffs near the end of a sentence', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(
        '你好,ti',
        '你好,天气真不错。',
      );
      expect(result).toEqual('你好,天气真不错。');
    });

    it('should accept multiple diffs nicely', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(
        'さきほど見た天気予報によると、あした',
        '先ほど見た天気予報によると、明日は晴れのようです。',
      );
      expect(result).toEqual(
        'さきほど見た天気予報によると、明日は晴れのようです。',
      );
    });

    it('should accept the new sentence if it is very different from the old one', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(
        'ラーメンが食べ',
        'チャーハンとラーメン、どちらにしますか?',
      );
      expect(result).toEqual('チャーハンとラーメン、どちらにしますか?');
    });

    it('should accept the new sentence if it is very different from the old one', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(
        'I want to eat a delicious hamburger.',
        'Which do you want, a hamburger or a sandwich?',
      );
      expect(result).toEqual('Which do you want, a hamburger or a sandwich?');
    });

    it('should not insert both deleted and inserted text at the same position', () => {
      // This is an edge case test. Length of '急に天気が悪くなって' is MODIFIABLE_TEXT_LENGTH.
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(
        'あれ!急に天気が悪くなって',
        'あれ??急に天気が悪くなってきたぞ!',
      );
      expect(result).toEqual('あれ!急に天気が悪くなってきたぞ!');
    });

    it('should handle edge cases nicely', () => {
      // This is an edge case test. diff-match-patch considers there is no
      // common part of these two text except for the last '。'.
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(
        'あめりかにいきたいな。',
        'アメリカに行きたいな、飛行機に乗って。',
      );
      expect(result).toEqual('アメリカに行きたいな、飛行機に乗って。');
    });

    it('should return newText if strings are identical', () => {
      const text = 'This is a test.';
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(text, text);
      expect(result).toEqual(text);
    });

    it('should return newText if strings have no common parts', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs('abc', 'def');
      expect(result).toEqual('def');
    });

    it('should return newText if diffs exceed MAX_DIFFS', () => {
      // MAX_DIFFS is 10.
      const text = 'a b c d e f g h i j k';
      const newText = '1 2 3 4 5 6 7 8 9 0 !';
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(text, newText);
      expect(result).toEqual(newText);
    });

    it('should return newText if result is identical to original text', () => {
      // text is 25 chars. MODIFIABLE_TEXT_LENGTH is 10.
      // 25 - 10 = 15.
      // We change the first char.
      const text = 'abcdefghijklmnopqrstuvwxy';
      const newText = '0bcdefghijklmnopqrstuvwxy';
      // diffs: [[-1, "a"], [1, "0"], [0, "bcdefghijklmnopqrstuvwxy"]]
      // i=0: op=-1, str="a". result.length=0 < 15. result="a", i becomes 1.
      // i=2: op=0, str="bcdef...". result.length=1 < 15. result="abcdef..."
      // result === text, so returns newText.
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(text, newText);
      expect(result).toEqual(newText);
    });

    it('should handle a mix of unnecessary and necessary diffs', () => {
      // text length 25. MODIFIABLE_TEXT_LENGTH 10. Threshold 15.
      const text = 'abcdefghijklmnopqrstuvwxy';
      // Change at index 0 (unnecessary) and index 20 (necessary)
      const newText = '0bcdefghijklmnopqrst1vwxy';
      // Expected: 'abcdefghijklmnopqrst1vwxy'
      const result = TEST_ONLY.ignoreUnnecessaryDiffs(text, newText);
      expect(result).toEqual('abcdefghijklmnopqrst1vwxy');
    });

    it('should handle empty original text', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs('', 'new text');
      expect(result).toEqual('new text');
    });

    it('should handle empty new text', () => {
      const result = TEST_ONLY.ignoreUnnecessaryDiffs('original text', '');
      expect(result).toEqual('');
    });
  });
});

describe('PvAppElement', () => {
  describe('initialization', () => {
    it('should create with default state when no state provided', () => {
      const element = new TEST_ONLY.PvAppElement();

      // Compare all state members with CONFIG_DEFAULT
      expect(element.state.aiConfig).toBe(CONFIG_DEFAULT.aiConfig);
      expect(element.state.expandAtOrigin).toBe(CONFIG_DEFAULT.expandAtOrigin);
      // Initial phrases are now loaded from the language definition by default
      expect(element.state.initialPhrases).toEqual(
        LANGUAGES['japaneseWithSingleRowKeyboard'].initialPhrases,
      );
      expect(element.state.persona).toBe(CONFIG_DEFAULT.persona);
      expect(element.state.sentenceSmallMargin).toBe(
        CONFIG_DEFAULT.sentenceSmallMargin,
      );
      expect(element.state.voiceName).toBe(CONFIG_DEFAULT.ttsVoice);
      expect(element.state.voicePitch).toBe(CONFIG_DEFAULT.voicePitch);
      expect(element.state.voiceSpeakingRate).toBe(
        CONFIG_DEFAULT.voiceSpeakingRate,
      );
      expect(element.state.lang.code).toBe('ja-JP');
    });

    it('should use provided state', () => {
      const storage = new ConfigStorage('test', TEST_CONFIG);
      const state = new State(storage);
      state.lang = LANGUAGES['japaneseWithSingleRowKeyboard'];
      const element = new TEST_ONLY.PvAppElement(state);

      // Compare all state members with TEST_CONFIG
      expect(element.state.aiConfig).toBe(TEST_CONFIG.aiConfig);
      expect(element.state.expandAtOrigin).toBe(TEST_CONFIG.expandAtOrigin);
      expect(element.state.initialPhrases).toEqual(TEST_CONFIG.initialPhrases);
      expect(element.state.persona).toBe(TEST_CONFIG.persona);
      expect(element.state.sentenceSmallMargin).toBe(
        TEST_CONFIG.sentenceSmallMargin,
      );
      expect(element.state.voiceName).toBe(TEST_CONFIG.ttsVoice);
      expect(element.state.voicePitch).toBe(TEST_CONFIG.voicePitch);
      expect(element.state.voiceSpeakingRate).toBe(
        TEST_CONFIG.voiceSpeakingRate,
      );
      expect(element.state.lang.code).toBe('ja-JP');
    });
  });

  describe('UI locale synchronization', () => {
    let element: InstanceType<typeof TEST_ONLY.PvAppElement>;

    afterEach(() => {
      element?.remove();
    });

    it('defaults to ja and dynamically switches to en when switching language to English', async () => {
      element = new TEST_ONLY.PvAppElement();
      document.body.appendChild(element);
      await element.updateComplete;
      await element.functionsBar?.updateComplete;

      expect(element.locale).toBe('');
      expect(element.state.lang.code).toBe('ja-JP');
      expect(TEST_ONLY.getLocale()).toBe('ja');
      expect(element.functionsBar?.shadowRoot?.textContent).toContain(
        'もとに戻す',
      );

      // Switch language to English
      (
        element as unknown as {onLanguageChangeClick: () => void}
      ).onLanguageChangeClick();
      await element.updateComplete;
      await element.functionsBar?.updateComplete;

      expect(element.state.lang.code).toBe('en-US');
      expect(TEST_ONLY.getLocale()).toBe('en');
      expect(element.functionsBar?.shadowRoot?.textContent).toContain('Undo');

      // Switch back to Japanese
      (
        element as unknown as {onLanguageChangeClick: () => void}
      ).onLanguageChangeClick();
      await element.updateComplete;
      await element.functionsBar?.updateComplete;

      expect(element.state.lang.code).toBe('ja-JP');
      expect(TEST_ONLY.getLocale()).toBe('ja');
      expect(element.functionsBar?.shadowRoot?.textContent).toContain(
        'もとに戻す',
      );
    });

    it('respects explicit feature-locale attribute when set even when input language is Japanese', async () => {
      element = new TEST_ONLY.PvAppElement();
      element.locale = 'en';
      document.body.appendChild(element);
      await element.updateComplete;

      expect(element.state.lang.code).toBe('ja-JP');
      expect(element.locale).toBe('en');
      expect(TEST_ONLY.getLocale()).toBe('en');

      // Dynamically changing locale property should also update locale
      element.locale = 'ja';
      await element.updateComplete;
      expect(TEST_ONLY.getLocale()).toBe('ja');
    });

    it('falls back to sourceLocale gracefully when an invalid locale is provided', async () => {
      element = new TEST_ONLY.PvAppElement();
      element.locale = 'invalid-locale';
      document.body.appendChild(element);
      await element.updateComplete;

      expect(element.locale).toBe('invalid-locale');
      expect(TEST_ONLY.getLocale()).toBe('en');
    });
  });

  describe('updateSuggestions sequence tagging', () => {
    class MockMacroApiClient extends MacroApiClient {
      public abortCalls = 0;
      public fetchCalls = 0;

      constructor(
        private fetchHandler: (
          text: string,
          context: unknown,
        ) => Promise<[string[], string[]] | null>,
      ) {
        super();
      }

      override abortFetch() {
        this.abortCalls++;
        super.abortFetch();
      }

      override async fetchSuggestions(
        textValue: string,
        _language: string,
        _model: string,
        context: {
          sentenceMacroId: string;
          wordMacroId: string;
          persona: string;
          lastOutputSpeech: string;
          lastInputSpeech: string;
          conversationHistory: string;
          sentenceEmotion: string;
        },
      ): Promise<[string[], string[]] | null> {
        this.fetchCalls++;
        return this.fetchHandler(textValue, context);
      }
    }

    it('discards delayed in-flight suggestions when newer input advances sequence ID (Gate 3)', async () => {
      const storage = new ConfigStorage('test', TEST_CONFIG);
      const state = new State(storage);
      state.lang = LANGUAGES['englishWithSingleRowKeyboard'];

      const firstResolvers: Array<
        (value: [string[], string[]] | null) => void
      > = [];
      const secondResolvers: Array<
        (value: [string[], string[]] | null) => void
      > = [];

      const mockClient = new MockMacroApiClient(async text => {
        if (text.includes('first')) {
          return new Promise<[string[], string[]] | null>(resolve =>
            firstResolvers.push(resolve),
          );
        } else {
          return new Promise<[string[], string[]] | null>(resolve =>
            secondResolvers.push(resolve),
          );
        }
      });

      const element = new TEST_ONLY.PvAppElement(state, mockClient);

      // 1. Trigger first suggestion request (seq 1)
      state.text = 'first';
      void element.updateSuggestions();
      // Wait for debounce timer (up to 150-300ms) to dispatch
      await new Promise(resolve => window.setTimeout(resolve, 250));

      // 2. Trigger second suggestion request (seq 2, advancing sequence ID)
      state.text = 'second';
      void element.updateSuggestions();
      // Wait for debounce timer (up to 150-300ms) to dispatch
      await new Promise(resolve => window.setTimeout(resolve, 250));

      // 3. Resolve second request first
      expect(secondResolvers.length).toBe(1);
      secondResolvers[0]([['Second suggestion'], ['secondWord']]);
      await new Promise(resolve => window.setTimeout(resolve, 50));
      expect(element.suggestions.map(s => s.value)).toEqual([
        'Second suggestion',
      ]);
      expect(element.words).toEqual(['secondWord']);

      // 4. Resolve first request later (out-of-order settlement)
      expect(firstResolvers.length).toBe(1);
      firstResolvers[0]([['Stale first suggestion'], ['staleWord']]);
      await new Promise(resolve => window.setTimeout(resolve, 50));

      // 5. Assert stale first suggestion was discarded by Gate 3!
      expect(element.suggestions.map(s => s.value)).toEqual([
        'Second suggestion',
      ]);
      expect(element.words).toEqual(['secondWord']);
    });

    it('suppresses pre-dispatch execution when sequence ID advances during debounce (Gate 2)', async () => {
      const storage = new ConfigStorage('test', TEST_CONFIG);
      const state = new State(storage);
      state.lang = LANGUAGES['englishWithSingleRowKeyboard'];

      let executedCalls = 0;
      const mockClient = new MockMacroApiClient(async () => {
        executedCalls++;
        return [['Result'], ['word']];
      });

      const element = new TEST_ONLY.PvAppElement(state, mockClient);

      state.text = 'a';
      void element.updateSuggestions(); // seq 1 scheduled

      // Quickly type 'b' before debounce fires
      state.text = 'ab';
      void element.updateSuggestions(); // seq 2 scheduled, seq 1 cancelled

      await new Promise(resolve => window.setTimeout(resolve, 200));

      // Only the latest request (seq 2) should execute
      expect(executedCalls).toBe(1);
      expect(element.suggestions.map(s => s.value)).toEqual(['Result']);
    });

    it('discards cached initial suggestions if sequence ID advances before cache render (Gate 1)', async () => {
      const storage = new ConfigStorage('test', TEST_CONFIG);
      const state = new State(storage);
      state.lang = LANGUAGES['englishWithSingleRowKeyboard'];

      const mockClient = new MockMacroApiClient(async () => {
        return [['Initial phrase 1'], ['word']];
      });

      const element = new TEST_ONLY.PvAppElement(state, mockClient);

      // Populate initial cache by running blank update with history
      state.text = '';
      element.conversationHistory = [[Date.now(), 'User: hi']];
      void element.updateSuggestions();
      await new Promise(resolve => window.setTimeout(resolve, 50));
      expect(element.suggestions.map(s => s.value)).toEqual([
        'Initial phrase 1',
      ]);

      // Set suggestions to something else
      element.suggestions = [];

      // Intercept cache retrieval to advance sequence ID right before Gate 1 check
      const originalCache = (
        element as unknown as {
          cachedInitialSuggestionsByLanguage: Map<string, unknown>;
        }
      ).cachedInitialSuggestionsByLanguage;
      let intercepted = false;
      const proxyMap = {
        get(key: string) {
          const res = originalCache.get(key);
          // Advance sequence ID to simulate an interleaving user event
          (element as unknown as {suggestionRequestId: number})
            .suggestionRequestId++;
          intercepted = true;
          return res;
        },
      };
      (
        element as unknown as {cachedInitialSuggestionsByLanguage: unknown}
      ).cachedInitialSuggestionsByLanguage = proxyMap;

      void element.updateSuggestions();
      expect(intercepted).toBeTrue();
      // Assert: Gate 1 prevented the stale cache from mutating UI
      expect(element.suggestions).toEqual([]);

      // Restore cache
      (
        element as unknown as {cachedInitialSuggestionsByLanguage: unknown}
      ).cachedInitialSuggestionsByLanguage = originalCache;
    });

    it('aborts prior requests via abortFetch on every new input', () => {
      const storage = new ConfigStorage('test', TEST_CONFIG);
      const state = new State(storage);
      state.lang = LANGUAGES['englishWithSingleRowKeyboard'];

      const mockClient = new MockMacroApiClient(async () => null);
      const element = new TEST_ONLY.PvAppElement(state, mockClient);

      expect(mockClient.abortCalls).toBe(0);
      void element.updateSuggestions();
      expect(mockClient.abortCalls).toBe(1);
      void element.updateSuggestions();
      expect(mockClient.abortCalls).toBe(2);
    });

    it('correctly resets loading state even when out-of-order request is discarded by Gate 3', async () => {
      const storage = new ConfigStorage('test', TEST_CONFIG);
      const state = new State(storage);
      state.lang = LANGUAGES['englishWithSingleRowKeyboard'];

      const firstResolvers: Array<
        (value: [string[], string[]] | null) => void
      > = [];
      const secondResolvers: Array<
        (value: [string[], string[]] | null) => void
      > = [];

      const mockClient = new MockMacroApiClient(async text => {
        if (text.includes('first')) {
          return new Promise<[string[], string[]] | null>(resolve =>
            firstResolvers.push(resolve),
          );
        } else {
          return new Promise<[string[], string[]] | null>(resolve =>
            secondResolvers.push(resolve),
          );
        }
      });

      const element = new TEST_ONLY.PvAppElement(state, mockClient);

      state.text = 'first';
      element.updateSuggestions();
      await new Promise(resolve => window.setTimeout(resolve, 10));

      state.text = 'second';
      element.updateSuggestions();
      await new Promise(resolve => window.setTimeout(resolve, 250));

      expect(element.isLoading).toBeTrue();

      // Resolve second
      secondResolvers[0]([['Second'], ['w2']]);
      await new Promise(resolve => window.setTimeout(resolve, 50));
      // Still 1 in-flight (first request)
      expect(element.isLoading).toBeTrue();

      // Resolve first (stale)
      firstResolvers[0]([['First'], ['w1']]);
      await new Promise(resolve => window.setTimeout(resolve, 50));
      // Now all finished, isLoading must be false
      expect(element.isLoading).toBeFalse();
      expect(element.suggestions.map(s => s.value)).toEqual(['Second']);
    });

    it('immediately resets loading state when Gate 1 hits cache', async () => {
      const storage = new ConfigStorage('test', TEST_CONFIG);
      const state = new State(storage);
      state.lang = LANGUAGES['englishWithSingleRowKeyboard'];

      const mockClient = new MockMacroApiClient(async () => {
        return [['Cached Phrase'], ['word']];
      });

      const element = new TEST_ONLY.PvAppElement(state, mockClient);

      // Warm up cache
      state.text = '';
      element.conversationHistory = [[Date.now(), 'User: hi']];
      element.updateSuggestions();
      await new Promise(resolve => window.setTimeout(resolve, 50));
      expect(element.suggestions.map(s => s.value)).toEqual(['Cached Phrase']);

      // Simulate a pending in-flight loading state
      element.isLoading = true;

      // Trigger updateSuggestions with blank text hitting the cache
      element.updateSuggestions();
      expect(element.isLoading).toBeFalse();
      expect(element.suggestions.map(s => s.value)).toEqual(['Cached Phrase']);
    });

    it('resets loading state even if fetchSuggestions rejects with an error', async () => {
      const storage = new ConfigStorage('test', TEST_CONFIG);
      const state = new State(storage);
      state.lang = LANGUAGES['englishWithSingleRowKeyboard'];

      const mockClient = new MockMacroApiClient(async () => {
        throw new Error('Simulated network error');
      });
      const element = new TEST_ONLY.PvAppElement(state, mockClient);

      state.text = 'query';
      element.updateSuggestions();
      await new Promise(resolve => window.setTimeout(resolve, 250));

      expect(element.isLoading).toBeFalse();
    });
  });

  describe('formatConversationHistory', () => {
    const now = Date.now();
    const history: [number, string][] = [
      [now - 7 * 3600 * 1000, 'message 1'], // 7 hours ago
      [now - 6 * 3600 * 1000, 'message 2'], // 6 hours ago
      [now - 5 * 3600 * 1000, 'message 3'], // 5 hours ago
      [now - 4 * 3600 * 1000, 'message 4'], // 4 hours ago
      [now - 3 * 3600 * 1000, 'message 5'], // 3 hours ago
      [now - 2 * 3600 * 1000, 'message 6'], // 2 hours ago
      [now - 1 * 3600 * 1000, 'message 7'], // 1 hour ago
    ];

    it('should return an empty string for an empty history', () => {
      const result = TEST_ONLY.formatConversationHistory(
        [],
        now - 6 * 3600 * 1000,
        5,
      );

      expect(result).toEqual('');
    });

    it('should filter out messages older than minEpochMs', () => {
      const result = TEST_ONLY.formatConversationHistory(
        history,
        now - 5.5 * 3600 * 1000, // 5.5 hours ago
        10,
      );

      expect(result).toEqual(
        ['message 3', 'message 4', 'message 5', 'message 6', 'message 7'].join(
          '\n',
        ),
      );
    });

    it('should limit the number of messages to maxCount', () => {
      const result = TEST_ONLY.formatConversationHistory(
        history,
        now - 8 * 3600 * 1000, // 8 hours ago
        3,
      );

      expect(result).toEqual(
        ['message 5', 'message 6', 'message 7'].join('\n'),
      );
    });
  });
});
