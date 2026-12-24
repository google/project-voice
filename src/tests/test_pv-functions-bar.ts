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

import {PvFunctionsBar} from '../pv-functions-bar.js';

describe('PvFunctionsBar', () => {
  let element: PvFunctionsBar;

  beforeEach(() => {
    element = new PvFunctionsBar();
  });

  it('should initialize isTtsReading to false', () => {
    expect(element.isTtsReading).toBeFalse();
  });

  it('should dispatch CustomEvent properly in fireEvent', () => {
    let eventFired = false;
    element.addEventListener('test-event', (e: Event) => {
      eventFired = true;
      expect((e as CustomEvent).detail.callee).toBe(element);
    });
    element.fireEvent(
      'test-event' as unknown as Parameters<typeof element.fireEvent>[0],
    );
    expect(eventFired).toBeTrue();
  });
});
