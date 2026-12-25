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
"""Smoke test suite validating that all prompt templates in shared/prompts load and render.

Value & Purpose:
1. Safety net for uncovered templates: While key templates have dedicated unit tests
   with semantic assertions (e.g. test_sentence_generic.py), some templates (such as
   SentenceMandarin, WordMandarin, EmojiGeneric, and MemoryGeneric) do not yet have
   dedicated test suites. This test serves as a smoke test ensuring none are broken.
2. Syntax and compile check: Automatically verifies that every Jinja2 template in
   shared/prompts can be compiled without syntax errors by macro.JINJA_ENV.
3. Rendering smoke check: Ensures that all templates can be rendered with standard
   macro inputs and produce non-empty outputs.
"""

import glob
import os
import sys
import unittest

# Ensure the repository root is in sys.path to import macro
repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
if repo_root not in sys.path:
  sys.path.insert(0, repo_root)

import macro


class TestPromptsLoading(unittest.TestCase):
  """Validates all Jinja2 templates in shared/prompts."""

  @classmethod
  def setUpClass(cls):
    cls.prompts_dir = os.path.join(repo_root, 'shared', 'prompts')
    cls.template_paths = glob.glob(os.path.join(cls.prompts_dir, '*.jinja2'))

  def test_prompts_directory_exists_and_not_empty(self):
    """Verify that shared/prompts exists and contains .jinja2 templates."""
    self.assertTrue(
        os.path.isdir(self.prompts_dir),
        f"Prompts directory does not exist: {self.prompts_dir}",
    )
    self.assertGreater(
        len(self.template_paths),
        0,
        f"No .jinja2 templates found in: {self.prompts_dir}",
    )

  def test_all_templates_compile(self):
    """Verify that all .jinja2 templates compile without Jinja syntax errors."""
    for path in self.template_paths:
      template_name = os.path.basename(path)
      with self.subTest(template=template_name):
        try:
          template = macro.JINJA_ENV.get_template(template_name)
          self.assertIsNotNone(template)
        except Exception as e:
          self.fail(f"Failed to load/compile template '{template_name}': {e}")

  def test_render_all_templates(self):
    """Verify that all templates render successfully with standard test contexts."""
    sample_context = {
        'text': 'test text',
        'num': 5,
        'language': 'English',
        'lastInputSpeech': 'Hello partner',
        'lastOutputSpeech': 'Hello user',
        'conversationHistory': 'User: Hi\nPartner: Hello',
        'persona': 'Interests: Reading, Coding',
        'sentenceEmotion': 'Statement',
    }

    for path in self.template_paths:
      template_name = os.path.basename(path)
      with self.subTest(template=template_name):
        template = macro.JINJA_ENV.get_template(template_name)
        rendered = template.render(sample_context)
        self.assertIsInstance(rendered, str)
        self.assertTrue(
            len(rendered.strip()) > 0,
            f"Template '{template_name}' rendered empty output.")


if __name__ == '__main__':
  unittest.main()
