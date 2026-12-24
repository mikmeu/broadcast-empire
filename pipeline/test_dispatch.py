#!/usr/bin/env python3
"""The dispatcher's releases: every way one got stuck, or cost a build that could only fail.

    python3 pipeline/test_dispatch.py

GitHub is a stand-in that writes down what it is asked; git is real, in a temporary folder."""
import json
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import dispatch
from dispatch import GitHub, Pipeline

VERSION = '0.26.0'
BUNDLE = 746
dispatch.log = lambda message: None


class FakeGitHub:
    def __init__(self):
        self.calls: list[tuple] = []
        self.comments: list[str] = []
        self.runs: dict[str, list[dict]] = {}
        self.open_prs: list[dict] = []
        self.merged = False
        self.fail: set[str] = set()

    def gh(self, *args, input=None, check=True):
        self.calls.append(args)
        if ' '.join(args[:2]) in self.fail:
            raise RuntimeError(f'gh {" ".join(args[:2])}: refused')
        if args[:2] == ('pr', 'create'):
            return 'https://github.com/o/r/pull/900\n'
        if args[:2] == ('pr', 'merge'):
            if self.merged:
                raise RuntimeError('already merged')
            self.merged = True
        return ''

    def json(self, *args):
        self.calls.append(args)
        if args[:2] == ('run', 'list'):
            return self.runs.get(args[args.index('--workflow') + 1], [])
        if args[:2] == ('pr', 'list'):
            return self.open_prs
        if args[:2] == ('pr', 'view'):
            return {'state': 'MERGED' if self.merged else 'OPEN', 'mergeCommit': {'oid': 'abc'} if self.merged else None}
        return []

    def comment(self, number, body):
        if 'comment' in self.fail:
            raise RuntimeError('no comment')
        self.comments.append(body)

    def failed_log(self, run_id, lines=150):
        return 'the log'

    def edit(self, *args, **kwargs):
        pass

    def did(self, *start) -> int:
        return sum(1 for call in self.calls if call[:len(start)] == start)


def git(path, *args):
    return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *args], cwd=path, check=True, capture_output=True, text=True).stdout.strip()


class Releases(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        p = self.p = object.__new__(Pipeline)
        p.s = SimpleNamespace(owner='mike', bot='bot', repo='o/r', work=self.dir / 'work', checkout=self.dir / 'checkout', state_dir=self.dir, max_jobs=2)
        self.gh = p.gh = FakeGitHub()
        self.bundle = {'phase': 'open', 'issue': BUNDLE}
        p.state = {'issues': {}, 'jobs': {}, 'bundles': {VERSION: self.bundle}, 'mail': {}}
        p.state_file = self.dir / 'state.json'
        p.procs = {}
        self.stages = {}
        p.issues = {BUNDLE: {'number': BUNDLE, 'title': 'Release', 'labels': [{'name': 'bundle'}], 'body': '', 'comments': []}}
        p.items = {}
        p.stage = lambda number: self.stages.get(number, '')
        p.record_usage = lambda *args, **kwargs: ''

    def member(self, number, stage='Ready to release'):
        self.stages[number] = stage
        self.p.issues[number] = {'number': number, 'title': 'x', 'labels': [], 'body': '', 'comments': [], 'milestone': {'title': VERSION}}

    def say(self, text):
        self.p.bundle_comment(BUNDLE, *dispatch.parse_comment(text))

    def worktree(self, version, section):
        """The version's branch on a remote, and the release agent's worktree with a commit that prepares `version`."""
        remote, path = self.dir / 'remote.git', self.p.s.work / f'release-{VERSION}'
        git(self.dir, 'init', '-q', '--bare', str(remote))
        path.mkdir(parents=True)
        git(path, 'init', '-q')
        git(path, 'config', 'user.name', 't')
        git(path, 'config', 'user.email', 't@t')
        git(path, 'remote', 'add', 'origin', str(remote))
        (path / 'package.json').write_text('{"version": "0.25.1"}')
        (path / 'CHANGELOG.md').write_text('## 0.25.1 (22 December 2026)\n')
        git(path, 'add', '.')
        git(path, 'commit', '-qm', 'before')
        git(path, 'push', '-q', 'origin', f'HEAD:refs/heads/next/{VERSION}')
        (path / 'package.json').write_text(json.dumps({'version': version}))
        (path / 'CHANGELOG.md').write_text(f'## {section} (24 December 2026)\n')
        git(path, 'commit', '-qam', 'prepare')
        return path, remote

    ANSWER = {'session_id': 's', 'result': 'The notes.\n```json\n{"version": "0.26.0", "title": "T"}\n```'}

    # ---- comments

    def test_a_version_with_nothing_in_it_is_not_released(self):
        self.say('/release')
        self.assertEqual(self.bundle['phase'], 'open')
        self.assertIn('nothing to build', self.gh.comments[0])

    def test_release_now_with_nothing_ready_moves_nothing(self):
        self.member(1, 'Building')
        self.say('/release now')
        self.assertEqual((self.bundle['phase'], self.p.issues[1]['milestone']['title']), ('open', VERSION))

    def test_release_with_ready_issues_begins(self):
        self.member(1)
        self.say('/release')
        self.assertEqual((self.bundle['phase'], self.bundle['members']), ('prepare', [1]))

    def test_a_comment_before_the_release_began_is_answered(self):
        self.say('Fix it and retry')
        self.assertEqual(self.bundle['phase'], 'open')
        self.assertIn('`/release` starts it', self.gh.comments[0])

    def test_a_comment_on_a_failed_release_goes_to_the_agent(self):
        self.bundle['phase'] = 'failed'
        self.say('Fix it and retry')
        self.assertEqual((self.bundle['phase'], self.bundle['feedback']), ('prepare', ['Fix it and retry']))

    def test_try_again_builds_again_without_the_agent(self):
        self.bundle.update(phase='failed', built=True, failure='x')
        self.say('Try again')
        self.assertEqual(self.bundle['phase'], 'building')
        self.assertNotIn('failure', self.bundle)
        self.assertEqual(self.gh.did('workflow', 'run', 'release.yml'), 1)

    def test_release_does_not_restart_a_version_being_published(self):
        self.member(1)
        self.bundle['phase'] = 'website'
        self.say('/release')
        self.assertEqual(self.bundle['phase'], 'website')

    def test_a_comment_while_the_agent_works_waits_for_its_answer(self):
        self.bundle['phase'] = 'preparing'
        self.say('Name it "The mods"')
        self.assertEqual(self.bundle['phase'], 'preparing')
        self.p.after_release(VERSION, self.ANSWER)
        self.assertEqual((self.bundle['phase'], self.bundle['feedback']), ('prepare', ['Name it "The mods"']))
        self.assertEqual(self.gh.did('workflow', 'run'), 0)

    # ---- after the agent

    def test_an_agent_that_prepared_nothing_starts_no_build(self):
        self.worktree('0.25.1', '0.25.1')
        self.p.after_release(VERSION, {**self.ANSWER, 'result': 'I have not prepared it.'})
        self.assertEqual(self.bundle['phase'], 'failed')
        self.assertEqual(self.gh.did('workflow', 'run'), 0)
        for words in ('package.json says 0.25.1', 'CHANGELOG.md has no section', 'I have not prepared it.'):
            self.assertIn(words, self.gh.comments[0])

    def test_a_prepared_version_is_pushed_and_built_with_a_new_pull_request(self):
        path, remote = self.worktree(VERSION, VERSION)
        self.member(1)
        self.bundle['pr'] = 748  # closed: GitHub lists no open one
        self.p.after_release(VERSION, self.ANSWER)
        self.assertEqual((self.bundle['phase'], self.bundle['pr']), ('building', 900))
        self.assertEqual(git(remote, 'rev-parse', f'next/{VERSION}'), git(path, 'rev-parse', 'HEAD'))

    def test_an_open_pull_request_is_used_again(self):
        self.gh.open_prs = [{'number': 5}]
        self.p.release_pr(VERSION, 'notes')
        self.assertEqual((self.bundle['pr'], self.gh.did('pr', 'create')), (5, 0))

    def test_what_was_pushed_meanwhile_is_taken_in(self):
        path, remote = self.worktree(VERSION, VERSION)
        other = self.dir / 'other'
        git(self.dir, 'clone', '-q', '-b', f'next/{VERSION}', str(remote), str(other))
        (other / 'new.txt').write_text('x')
        git(other, 'add', '.')
        git(other, 'commit', '-qm', 'meanwhile')
        git(other, 'push', '-q')
        self.p.after_release(VERSION, self.ANSWER)
        self.assertEqual(self.bundle['phase'], 'building')
        self.assertIn('new.txt', git(remote, 'ls-tree', '--name-only', f'next/{VERSION}'))

    def test_an_error_after_the_agent_is_told_and_does_not_leave_it_preparing(self):
        self.bundle['phase'] = 'preparing'
        self.p.handling_failed('release-0.26.0', {'agent': 'release', 'meta': {'version': VERSION}}, 'boom')
        self.assertEqual((self.bundle['phase'], len(self.gh.comments)), ('failed', 1))

    def test_an_agent_that_fails_three_times_is_told(self):
        for _ in range(3):
            self.p.failed('release-0.26.0', {'agent': 'release', 'meta': {'version': VERSION}}, 'boom')
        self.assertEqual((self.bundle['phase'], len(self.gh.comments)), ('failed', 1))

    # ---- the build and the publishing

    def test_a_build_that_never_starts_is_told(self):
        self.bundle.update(phase='building', dispatched=(datetime.now(timezone.utc) - timedelta(minutes=16)).isoformat())
        self.p.check_release(VERSION)
        self.assertEqual(self.bundle['phase'], 'failed')

    def test_a_publish_that_stopped_halfway_goes_on(self):
        self.bundle.update(phase='publish', pr=5, meta={}, notes='n')
        self.p.git = lambda *args, **kwargs: 'tip'
        self.gh.fail = {'release edit'}
        self.p.releases()
        self.assertEqual(self.bundle['phase'], 'publish')
        self.gh.fail = set()
        self.p.releases()
        self.assertEqual((self.bundle['phase'], self.gh.did('pr', 'merge')), ('website', 1))

    def test_a_step_that_keeps_failing_is_told_once(self):
        self.bundle.update(phase='publish', pr=5, meta={}, notes='n')
        self.gh.fail = {'pr merge'}
        for _ in range(5):
            self.p.releases()
        self.assertEqual(len(self.gh.comments), 1)
        self.assertIn('stuck at "publish"', self.gh.comments[0])

    # ---- the long tests

    def red(self, number, conclusion='failure'):
        self.gh.runs['long.yml'] = [{'databaseId': number + 100, 'status': 'completed', 'conclusion': 'cancelled', 'url': 'u'},
                                    {'databaseId': number, 'status': 'completed', 'conclusion': conclusion, 'url': 'u'}]

    def test_long_tests_are_told_when_they_turn_red(self):
        for number, conclusion, told in ((1, 'success', 0), (2, 'failure', 1), (2, 'failure', 1), (3, 'failure', 1), (4, 'success', 1), (5, 'failure', 2)):
            self.red(number, conclusion)
            self.p.watch_long_tests(VERSION)
            self.assertEqual(len(self.gh.comments), told, (number, conclusion))

    def test_the_agent_is_told_of_red_long_tests_and_of_the_failed_build(self):
        self.red(1)
        self.bundle.update(phase='prepare', session='s', failure='The build failed.', feedback=['Fix it'])
        self.p.worktree = lambda *args: self.dir
        prompts = []
        self.p.start = lambda key, agent, path, prompt, meta, resume=None: prompts.append(prompt)
        self.p.prepare_release(VERSION)
        self.assertEqual(self.bundle['phase'], 'preparing')
        self.assertIn('The long tests last failed', prompts[0])
        self.assertIn('\n\nThe build failed.\n\nMike: Fix it', prompts[0])
        self.assertNotIn('Mike: The', prompts[0])


class FailedLog(unittest.TestCase):
    def test_a_steps_own_error_is_named(self):
        gh = object.__new__(GitHub)
        gh.s = SimpleNamespace(repo='o/r')
        gh.gh = lambda *args, **kwargs: '\n'.join(f'prepared\tstep\t2026-12-15T20:20:50.1Z {line}' for line in (
            'npm warn deprecated glob', '##[error]package.json says 0.25.1, not 0.26.0', '##[error]Process completed with exit code 1.'))
        self.assertEqual(gh.failed_log(1), 'prepared:\n  package.json says 0.25.1, not 0.26.0')


if __name__ == '__main__':
    unittest.main()
