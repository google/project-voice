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
"""Tests for main application entrypoint and security configuration."""

import runpy
from unittest import mock

import main


def test_app_debug_disabled_by_default():
  assert not main.app.debug


def test_main_entrypoint_does_not_enable_debug(monkeypatch):
  monkeypatch.delenv('FLASK_DEBUG', raising=False)
  with mock.patch('flask.Flask.run') as mock_run:
    runpy.run_module('main', run_name='__main__')
    assert mock_run.called
    assert mock_run.call_args.kwargs.get('debug') is not True


def test_index_renders_base_pv_app_attributes():
  client = main.app.test_client()
  response = client.get('/')
  assert response.status_code == 200
  html = response.get_data(as_text=True)
  assert (
      '<pv-app'
      ' feature-enable-speech-input feature-enable-sentence-emotion></pv-app>'
      in html
  )
