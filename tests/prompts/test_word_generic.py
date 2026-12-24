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
"""Behavioral tests for the WordGeneric Jinja2 prompt template."""

import unittest

import macro


class TestWordGenericTemplate(unittest.TestCase):
  """Verifies variable interpolation and conditional blocks in WordGeneric."""

  TEMPLATE_FILE = 'WordGeneric20240628.jinja2'

  TEXT = 'Hello wo'
  NUM = 3
  LANGUAGE = 'English'
  LAST_INPUT_SPEECH = "I'm heading to the school."
  LAST_OUTPUT_SPEECH = "Great, let's meet there."
  HISTORY = 'User: Where are you? You: On my way.'
  PERSONA = 'Age: 30, Interests: Hiking, Reading'

  def setUp(self):
    self.template = macro.JINJA_ENV.get_template(self.TEMPLATE_FILE)

  def _render(self, **overrides):
    inputs = {
        'text': self.TEXT,
        'num': self.NUM,
        'language': self.LANGUAGE,
        'lastInputSpeech': None,
        'lastOutputSpeech': None,
        'conversationHistory': None,
        'persona': None,
    }
    inputs.update(overrides)
    return self.template.render(inputs)

  def test_minimal_interpolates_required_fields_and_omits_optional_sections(
      self):
    rendered = self._render()

    self.assertIn(f'sentence: "{self.TEXT}"', rendered)
    self.assertIn(str(self.NUM), rendered)
    self.assertIn(self.LANGUAGE, rendered)
    self.assertNotIn('Partner:', rendered)
    self.assertNotIn('conversation history', rendered)
    self.assertNotIn("user's profile", rendered)

  def test_conversation_context_included_when_last_input_speech_set(self):
    rendered = self._render(
        lastInputSpeech=self.LAST_INPUT_SPEECH,
        lastOutputSpeech=self.LAST_OUTPUT_SPEECH,
    )

    self.assertIn(self.LAST_INPUT_SPEECH, rendered)
    self.assertIn(self.LAST_OUTPUT_SPEECH, rendered)
    self.assertNotIn('conversation history', rendered)
    self.assertNotIn("user's profile", rendered)

  def test_conversation_history_included_with_context(self):
    rendered = self._render(
        lastInputSpeech=self.LAST_INPUT_SPEECH,
        lastOutputSpeech=self.LAST_OUTPUT_SPEECH,
        conversationHistory=self.HISTORY,
    )

    self.assertIn(self.LAST_INPUT_SPEECH, rendered)
    self.assertIn(self.LAST_OUTPUT_SPEECH, rendered)
    self.assertIn(self.HISTORY, rendered)

  def test_persona_included_only_when_non_empty(self):
    without_persona = self._render(persona='')
    with_persona = self._render(persona=self.PERSONA)
    with_context_and_persona = self._render(
        lastInputSpeech=self.LAST_INPUT_SPEECH,
        lastOutputSpeech=self.LAST_OUTPUT_SPEECH,
        conversationHistory=self.HISTORY,
        persona=self.PERSONA,
    )

    self.assertNotIn("user's profile", without_persona)
    self.assertIn(self.PERSONA, with_persona)
    self.assertIn(self.PERSONA, with_context_and_persona)
    self.assertIn(self.HISTORY, with_context_and_persona)


if __name__ == '__main__':
  unittest.main()
