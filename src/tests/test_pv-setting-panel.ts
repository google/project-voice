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
import {PvSettingPanel} from '../pv-setting-panel.js';
import {State} from '../state.js';
import {TEST_CONFIG} from './test_config-storage.js';

describe('PvSettingPanel TTS dropdown sections', () => {
  let storage: ConfigStorage;
  let state: State;
  let element: PvSettingPanel;

  beforeEach(async () => {
    window.localStorage.clear();
    storage = new ConfigStorage('test', TEST_CONFIG);
    state = new State(storage);
    element = new PvSettingPanel();
    (element as unknown as {state: State}).state = state;
    document.body.appendChild(element);
    await element.updateComplete;
  });

  afterEach(() => {
    document.body.removeChild(element);
    window.localStorage.clear();
  });

  it('should render section headers and voice options correctly', async () => {
    spyOn(window.speechSynthesis, 'getVoices').and.returnValue([
      {
        name: 'Mock Web Voice',
        lang: 'ja-JP',
        default: false,
        localService: true,
        voiceURI: 'mock',
      },
    ] as unknown as SpeechSynthesisVoice[]);

    // Switch to TTS tab dynamically by finding the tab labeled 'VOICE'
    const tabs = Array.from(
      element.shadowRoot!.querySelectorAll('md-primary-tab'),
    );
    const ttsTabIndex = tabs.findIndex(tab =>
      tab.textContent?.includes('VOICE'),
    );
    (
      element as unknown as {activeSettingsTabIndex: number}
    ).activeSettingsTabIndex = ttsTabIndex;
    element.requestUpdate();
    await element.updateComplete;

    const select = element.shadowRoot!.querySelector('md-outlined-select');
    expect(select).not.toBeNull();

    const headers = Array.from(
      select!.querySelectorAll('.tts-section-header'),
    ).map(el => el.textContent?.trim());

    expect(headers).toContain('Web Speech API');

    const options = Array.from(
      select!.querySelectorAll('md-select-option'),
    ).map(el => el.getAttribute('value'));

    expect(options).toContain('Default');
    expect(options).toContain('Mock Web Voice');
  });
});
