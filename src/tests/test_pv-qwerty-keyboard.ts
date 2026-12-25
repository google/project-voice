/**
 * Copyright 2026 Google LLC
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

import '../keyboards/pv-qwerty-keyboard.js';

import {PvQwertyKeyboard} from '../keyboards/pv-qwerty-keyboard.js';

describe('PvQwertyKeyboard', () => {
  let element: PvQwertyKeyboard;

  beforeEach(async () => {
    element = document.createElement('pv-qwerty-keyboard') as PvQwertyKeyboard;
    document.body.appendChild(element);
    await element.updateComplete;
  });

  afterEach(() => {
    element.remove();
  });

  it('renders shift key button', () => {
    const shiftButton = element.shadowRoot?.querySelector('button.shift-key');
    expect(shiftButton).not.toBeNull();
    expect(shiftButton?.textContent?.trim()).toBe('⇧');
    expect(shiftButton?.classList.contains('active')).toBeFalse();
  });

  it('emits uppercase character and resets shift after typing', async () => {
    const shiftButton = element.shadowRoot?.querySelector(
      'button.shift-key',
    ) as HTMLButtonElement;
    expect(shiftButton).not.toBeNull();

    shiftButton.click();
    await element.updateComplete;
    expect(shiftButton.classList.contains('active')).toBeTrue();

    const emitted: string[] = [];
    element.addEventListener('character-select', (e: Event) => {
      emitted.push((e as CustomEvent<string>).detail);
    });

    const uppercaseButtons = Array.from(
      element.shadowRoot?.querySelectorAll('button') || [],
    );
    const upperA = uppercaseButtons.find(
      btn => btn.textContent?.trim() === 'A',
    );
    expect(upperA).not.toBeUndefined();
    upperA?.click();
    await element.updateComplete;

    expect(emitted).toEqual(['A']);
    expect(shiftButton.classList.contains('active')).toBeFalse();

    const lowercaseButtons = Array.from(
      element.shadowRoot?.querySelectorAll('button') || [],
    );
    const lowerA = lowercaseButtons.find(
      btn => btn.textContent?.trim() === 'a',
    );
    expect(lowerA).not.toBeUndefined();
    lowerA?.click();
    await element.updateComplete;

    expect(emitted).toEqual(['A', 'a']);
  });

  it('toggles shift state off when shift key is clicked again', async () => {
    const shiftButton = element.shadowRoot?.querySelector(
      'button.shift-key',
    ) as HTMLButtonElement;
    expect(shiftButton).not.toBeNull();

    shiftButton.click();
    await element.updateComplete;
    expect(shiftButton.classList.contains('active')).toBeTrue();

    shiftButton.click();
    await element.updateComplete;
    expect(shiftButton.classList.contains('active')).toBeFalse();

    const buttons = Array.from(
      element.shadowRoot?.querySelectorAll('button') || [],
    );
    expect(buttons.some(btn => btn.textContent?.trim() === 'a')).toBeTrue();
  });
});
