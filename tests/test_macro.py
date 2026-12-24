# Copyright 2026 Google LLC
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
"""Unit tests for macro execution, prompt rendering, and Gemini client caching."""

import json
from unittest import mock

import macro


def test_run_gemini_macro_reuses_cached_client(monkeypatch):
  monkeypatch.setattr(macro, '_gemini_client', None)

  fake_creds = mock.Mock()
  fake_client = mock.Mock()
  fake_response = mock.Mock(text='1. Hello')
  fake_client.models.generate_content.return_value = fake_response

  with (
      mock.patch(
          'macro.google.auth.default',
          return_value=(fake_creds, 'test-project'),
      ) as mock_auth_default,
      mock.patch(
          'macro.genai.Client',
          return_value=fake_client,
      ) as mock_genai_client,
  ):
    res1 = macro.RunGeminiMacro('gemini-3-flash-preview', 'hi', 0.0, 'English')
    res2 = macro.RunGeminiMacro('gemini-3-flash-preview', 'bye', 0.0, 'English')

  assert json.loads(res1) == {'messages': [{'text': '1. Hello'}]}
  assert json.loads(res2) == {'messages': [{'text': '1. Hello'}]}
  assert mock_auth_default.call_count == 1
  assert mock_genai_client.call_count == 1
  assert fake_client.models.generate_content.call_count == 2


def test_run_gemini_macro_postprocesses_response(monkeypatch):
  fake_client = mock.Mock()
  monkeypatch.setattr(macro, '_gemini_client', fake_client)

  fake_client.models.generate_content.return_value = mock.Mock(
      text='1. *Hello*§world')
  res = macro.RunGeminiMacro('gemini-3-flash-preview', 'prompt', 0.0, 'English')
  assert json.loads(res) == {'messages': [{'text': '1. Hello world'}]}

  fake_client.models.generate_content.return_value = mock.Mock(
      text='1. こんにちは 世界')
  res_ja = macro.RunGeminiMacro('gemini-3-flash-preview', 'prompt', 0.0,
                                'Japanese')
  assert json.loads(res_ja) == {'messages': [{'text': '1. こんにちは世界'}]}

  fake_client.models.generate_content.return_value = mock.Mock(text='')
  res_empty = macro.RunGeminiMacro('gemini-3-flash-preview', 'prompt', 0.0,
                                   'English')
  assert json.loads(res_empty) == {'messages': []}


def test_run_macro_word_generic_rewrites_spaces_and_passes_persona():
  with mock.patch(
      'macro.RunGeminiMacro', return_value='{"messages": []}') as mock_run:
    macro.RunMacro(
        'WordGeneric20240628',
        {
            'text': 'Hello world ',
            'num': 3,
            'language': 'English',
            'persona': 'Clinician',
        },
        0.5,
        'gemini-3-flash-preview',
    )

  assert mock_run.call_count == 1
  _, prompt, temperature, language = mock_run.call_args.args
  assert 'sentence: "Hello§world "' in prompt
  assert 'Clinician' in prompt
  assert temperature == 0.5
  assert language == 'English'


def test_run_macro_japanese_replaces_spaces_with_section_sign():
  with mock.patch(
      'macro.RunGeminiMacro', return_value='{"messages": []}') as mock_run:
    macro.RunMacro(
        'SentenceJapanese20240628',
        {
            'text': 'きょう は',
            'num': 3,
            'language': 'Japanese',
        },
        0.5,
        'gemini-3-flash-preview',
    )

  assert mock_run.call_count == 1
  _, prompt, _, language = mock_run.call_args.args
  assert 'きょう§は' in prompt
  assert language == 'Japanese'
