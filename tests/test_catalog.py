"""Catalog integrity through tools/check_catalog.py. Standalone: needs no installed package."""
from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location('check_catalog', REPO / 'tools/check_catalog.py')
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)
Error, encoded = checker.Error, checker.encoded


def read_json(path: Path):
    return json.loads(path.read_bytes())


def write(root: Path, rel: str, data) -> None:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data if isinstance(data, bytes) else data.encode())


def copy_repo(target: Path) -> Path:
    shutil.copytree(REPO, target, ignore=shutil.ignore_patterns('.git', '__pycache__', 'node_modules', 'dist'))
    return target


def git_blob(data: bytes) -> str:
    return hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()


def entries() -> dict:
    result = read_json(REPO / 'catalog/skills.json')['skills']
    result.update(read_json(REPO / 'catalog/additions.json')['skills'])
    return result


class FixtureCase(unittest.TestCase):
    """A disposable copy of the repository for negative cases."""

    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tempdir.cleanup)
        self.root = copy_repo(Path(self.tempdir.name) / 'repo')

    def assert_code(self, code, message=None):
        with self.assertRaises(Error) as exc:
            checker.check(self.root)
        self.assertEqual(exc.exception.code, code, str(exc.exception))
        if message:
            self.assertIn(message, str(exc.exception))


class RealCatalogTests(unittest.TestCase):
    def test_real_catalog_integrity_and_migration(self):
        out = checker.check(REPO)
        self.assertEqual(out['skills'], 128)
        # `veyrix2 library add` registers Skills on main without a PR, so the registered total is derived
        # from the tree instead of pinned: every folder outside the curated catalog is registered, and
        # every source record names a Skill folder.
        folders = {p.name for p in (REPO / 'skills').iterdir() if p.is_dir()}
        curated = set(read_json(REPO / 'catalog/skills.json')['skills']) | set(read_json(REPO / 'catalog/additions.json')['skills'])
        self.assertEqual(out['registered'], len(folders - curated))
        self.assertEqual(sorted({p.stem for p in (REPO / 'sources').glob('*.json')} - folders), [], 'source record without a Skill folder')
        self.assertEqual(out['migration'], {'KEEP': 43, 'DEFER': 3, 'EXCLUDE': 49})
        self.assertEqual(out['conflicts'], 5)
        self.assertEqual(out['instructions'], 1)
        self.assertEqual(out['host_runtime'], 'NOT_RUN')

    def test_writing_skills_are_individually_selectable(self):
        global_skills = read_json(REPO / 'global.json')['skills']
        kit_skills = {skill for kit in (REPO / 'kits').glob('*.json')
                      for skill in read_json(kit)['skills']}
        for name in ('style-guide', 'non-autoregressive-writing-pass', 'grammar-checker', 'brand-voice',
                     'humanizer-ko', 'writing-clearly-and-concisely', 'writing-code-comments',
                     'comment-strategist', 'awesome-code-cleanup', 'comment-analyzer'):
            with self.subTest(name=name):
                record = read_json(REPO / 'sources' / f'{name}.json')
                self.assertEqual(record['id'], name)
                self.assertNotIn(name, global_skills)
                self.assertNotIn(name, kit_skills)

    def test_comment_analyzer_preserves_agent_as_reference_only(self):
        record = read_json(REPO / 'sources/comment-analyzer.json')
        self.assertFalse(record['updatable'])
        self.assertEqual(record['origin'], 'v1-catalog:external-wrapped')
        self.assertEqual(set(record['files']), {'SKILL.md', 'UPSTREAM_AGENT.md', 'LICENSE.source.txt'})
        for path, sha in record['files'].items():
            self.assertEqual(hashlib.sha256((REPO / 'skills/comment-analyzer' / path).read_bytes()).hexdigest(), sha)

    def test_humanizer_ko_is_a_runtime_only_snapshot(self):
        record = read_json(REPO / 'sources/humanizer-ko.json')
        self.assertFalse(record['updatable'])  # a whole-repository update would import plugins and scripts
        self.assertEqual(set(record['files']), {
            'LICENSE.source.txt', 'SKILL.md', 'agents/openai.yaml',
            'references/academic-papers.md', 'references/spoken-scripts.md',
        })
        for path, sha in record['files'].items():
            self.assertEqual(hashlib.sha256((REPO / 'skills/humanizer-ko' / path).read_bytes()).hexdigest(), sha)

    def test_byte_count_covers_every_snapshot(self):
        actual = sum(p.stat().st_size for p in (REPO / 'skills').rglob('*') if p.is_file())
        self.assertEqual(checker.check(REPO)['bytes'], actual)

    def test_no_vue_or_operational_scope(self):
        catalog = read_json(REPO / 'catalog/skills.json')['skills']
        for name in ('vue', 'nuxt', 'pinia', 'impeccable', 'swift-concurrency', 'kotlin-coroutines-flows',
                     'flutter-apply-architecture-best-practices', 'wrangler'):
            self.assertNotIn(name, catalog)

    def test_preserved_local_origins_not_rebranded_external(self):
        catalog = read_json(REPO / 'catalog/skills.json')['skills']
        for name in ('api-contract', 'generated-code', 'java-style'):
            self.assertEqual(catalog[name]['upstream']['sourceType'], 'local-derived')

    def test_java_style_adaptation_preserves_source_provenance(self):
        entry = read_json(REPO / 'catalog/skills.json')['skills']['java-style']
        original = entry['original_files']['SKILL.md']
        adapted = entry['adapted_files']['SKILL.md']
        self.assertNotEqual(original, adapted)
        self.assertEqual(entry['files']['SKILL.md'], adapted)
        self.assertEqual(entry['adaptation_sources'][0]['path'],
                         'skills/java-spring/java-coding-standards/SKILL.md')
        self.assertEqual(entry['adaptation_sources'][0]['commit'],
                         '2053b47cd291db5d00d7c9df9932764aca7b3859')

    def test_every_conditional_has_limitations(self):
        for name, entry in entries().items():
            if entry['status'] == 'conditional':
                self.assertTrue(entry['limitations'], name)


class MigrationLedgerTests(FixtureCase):
    """catalog/migration.json is the immutable ledger of the 95 IDs reviewed from agent-reference."""

    def test_reintroductions_have_an_audit_trail(self):
        additions = read_json(REPO / 'catalog/additions.json')['skills']
        migration = read_json(REPO / 'catalog/migration.json')['decisions']
        for name in ('supabase-postgres-best-practices', 'navigation-3'):
            with self.subTest(name=name):
                self.assertEqual(migration[name]['decision'], 'EXCLUDE')
                record = additions[name]['reintroduced_from_exclusion']
                self.assertEqual(record['historical_decision'], 'EXCLUDE')
                self.assertEqual(record['source_commit'], additions[name]['origin']['commit'])
                self.assertTrue(record['reason'].strip())

    def test_reviewed_swift_and_coroutine_candidates_stay_out(self):
        migration = read_json(REPO / 'catalog/migration.json')['decisions']
        additions = read_json(REPO / 'catalog/additions.json')['skills']
        self.assertEqual(migration['swift-concurrency']['decision'], 'DEFER')
        self.assertEqual(migration['kotlin-coroutines-flows']['decision'], 'DEFER')
        self.assertEqual(migration['swiftui-expert-skill']['decision'], 'EXCLUDE')
        for name in ('swift-concurrency', 'swiftui-expert-skill', 'kotlin-coroutines-flows',
                     'kotlin-concurrency-and-flow', 'agp-9-upgrade', 'kotlin-tooling-agp9-migration'):
            self.assertNotIn(name, additions)
            self.assertFalse((REPO / 'skills' / name).exists(), name)

    def test_reintroduction_without_record_fails(self):
        data = read_json(self.root / 'catalog/additions.json')
        data['skills']['navigation-3'].pop('reintroduced_from_exclusion')
        write(self.root, 'catalog/additions.json', encoded(data))
        self.assert_code('MIGRATION', 'overlaps historical decision')

    def test_deferred_id_cannot_enter_as_addition(self):
        body = b'---\nname: swift-concurrency\ndescription: fixture\n---\nfixture\n'
        license_data = b'MIT fixture\n'
        write(self.root, 'skills/swift-concurrency/SKILL.md', body)
        write(self.root, 'skills/swift-concurrency/LICENSE.source.txt', license_data)
        data = read_json(self.root / 'catalog/additions.json')
        entry = copy.deepcopy(data['skills']['compose-ui-testing-patterns'])
        entry['path'] = 'skills/swift-concurrency'
        entry['files_git_blob'] = {'LICENSE.source.txt': git_blob(license_data), 'SKILL.md': git_blob(body)}
        data['skills']['swift-concurrency'] = entry
        write(self.root, 'catalog/additions.json', encoded(data))
        self.assert_code('MIGRATION', 'overlaps historical decision')

    def test_removal_record_keeps_the_decision_and_must_match_the_catalog(self):
        # python-testing-patterns left the library on 2026-12-10; the ledger keeps its KEEP decision.
        entry = read_json(REPO / 'catalog/migration.json')['decisions']['python-testing-patterns']
        self.assertEqual(entry['decision'], 'KEEP')
        self.assertTrue(entry['removed'].strip())
        data = read_json(self.root / 'catalog/migration.json')
        data['decisions']['python-testing-patterns'].pop('removed')  # a KEEP without a record must be in the catalog
        write(self.root, 'catalog/migration.json', encoded(data))
        self.assert_code('MIGRATION', 'Historical KEEP plus additions differ from catalog')
        data['decisions']['python-testing-patterns']['removed'] = entry['removed']
        data['decisions']['java-style']['removed'] = 'fixture'  # a recorded removal must leave the catalog
        write(self.root, 'catalog/migration.json', encoded(data))
        self.assert_code('MIGRATION', 'Historical KEEP plus additions differ from catalog')

    def test_missing_decision_reason_fails(self):
        data = read_json(self.root / 'catalog/migration.json')
        data['decisions']['java-style'].pop('reason')
        write(self.root, 'catalog/migration.json', encoded(data))
        self.assert_code('MIGRATION')


class SnapshotIntegrityTests(FixtureCase):
    def test_modified_vendor_bytes_fail(self):
        write(self.root, 'skills/java-style/SKILL.md', 'modified')
        self.assert_code('HASH')

    def test_changed_addition_byte_fails(self):
        skill = self.root / 'skills/jetpack-compose-performance/SKILL.md'
        skill.write_bytes(skill.read_bytes() + b'\n')
        self.assert_code('HASH', 'jetpack-compose-performance/SKILL.md')

    def test_unlisted_skill_folder_fails(self):
        write(self.root, 'skills/zz-unlisted/SKILL.md', '---\nname: zz-unlisted\ndescription: x\n---\n')
        self.assert_code('CATALOG')

    def test_addition_symlink_rejected(self):
        target = self.root / 'skills/taste-design/resources/DESIGN.md'
        data = target.read_bytes()
        target.unlink()
        (self.root / 'outside-design.md').write_bytes(data)
        target.symlink_to(self.root / 'outside-design.md')
        self.assert_code('SYMLINK')

    def test_frontmatter_name_must_match_folder(self):
        path = self.root / 'skills/regression-proof/SKILL.md'
        data = path.read_bytes().replace(b'name: regression-proof', b'name: other-name', 1)
        path.write_bytes(data)
        additions = read_json(self.root / 'catalog/additions.json')
        additions['skills']['regression-proof']['files_git_blob']['SKILL.md'] = git_blob(data)
        write(self.root, 'catalog/additions.json', encoded(additions))
        self.assert_code('FRONTMATTER')

    def test_upstream_trees_reconstruct_from_recorded_blobs(self):
        updated = checker.updated_ids(REPO)  # replaced by `veyrix2 library update`; sources/<id>.json owns the files
        for name, entry in read_json(REPO / 'catalog/additions.json')['skills'].items():
            intake = entry.get('intake')
            if not intake:
                continue
            with self.subTest(skill=name):
                checker.check_intake(name, entry)
                self.assertEqual(checker.upstream_tree_hash(intake['upstream_files']), intake['upstream_tree'])
                # Only the folder bytes move to sources/<id>.json after an update; the reviewed intake record still holds.
                if name not in updated:
                    for item in intake['upstream_files'].values():
                        data = (REPO / entry['path'] / item['path']).read_bytes()
                        self.assertEqual(checker.git_blob(data), item['git_blob'])
                if intake['kind'] == 'wrapped':
                    self.assertEqual(intake['upstream_files']['SKILL.md']['path'], 'UPSTREAM_SKILL.md')
                    self.assertEqual(entry['upstream']['sourceType'], 'external-wrapped')

    def test_changed_upstream_cannot_be_reblessed_as_original(self):
        entry = copy.deepcopy(read_json(REPO / 'catalog/additions.json')['skills']['taste-design'])
        entry['files_git_blob']['UPSTREAM_SKILL.md'] = checker.git_blob(b'changed source')
        with self.assertRaises(Error) as exc:
            checker.check_intake('taste-design', entry)
        self.assertEqual(exc.exception.code, 'ORIGIN')

    def test_trimming_a_reference_breaks_the_upstream_tree(self):
        entry = copy.deepcopy(read_json(REPO / 'catalog/additions.json')['skills']['taste-design'])
        entry['files_git_blob'].pop('resources/DESIGN.md')
        entry['intake']['upstream_files'].pop('resources/DESIGN.md')
        with self.assertRaises(Error) as exc:
            checker.check_intake('taste-design', entry)
        self.assertEqual(exc.exception.code, 'ORIGIN')

    def test_wrapper_cannot_be_relabelled_preserved(self):
        entry = copy.deepcopy(read_json(REPO / 'catalog/additions.json')['skills']['taste-design'])
        entry['upstream']['sourceType'] = 'external'
        with self.assertRaises(Error):
            checker.check_intake('taste-design', entry)

    def test_simplicity_trees_and_agent_adapter(self):
        additions = read_json(REPO / 'catalog/additions.json')['skills']
        for name in ('ponytail', 'ponytail-audit', 'ponytail-review', 'code-simplification',
                     'code-simplifier', 'codebase-design', 'improve-codebase-architecture'):
            entry = additions[name]
            files = entry['files_git_blob'].copy()
            files.pop('LICENSE.source.txt')
            if name == 'code-simplifier':
                self.assertEqual(entry['upstream']['sourceType'], 'external-wrapped')
                self.assertEqual(set(files), {'SKILL.md', 'UPSTREAM_AGENT.md'})
                # The Anthropic agent blob is not the Veyrix-authored Skill entrypoint.
                self.assertEqual(files['UPSTREAM_AGENT.md'], '05e361b4ef1b688203251989707f8a924a9ed266')
            else:
                self.assertEqual(entry['upstream']['sourceType'], 'external')
                tree = checker.upstream_tree_hash({rel: {'mode': '100644', 'git_blob': sha}
                                                   for rel, sha in files.items()})
                self.assertEqual(tree, entry['origin']['tree'], name)


class CompanionTests(FixtureCase):
    """`required_skills` must name known Skills without cycles; Veyrix 2 deploys them with the Skill."""

    def test_declared_companions_resolve(self):
        catalog = entries()
        self.assertEqual(checker.companions('ui-craft-animate', catalog), {'ui-craft-animate', 'ui-craft'})
        self.assertEqual(checker.companions('improve-codebase-architecture', catalog),
                         {'improve-codebase-architecture', 'codebase-design'})

    def test_cyclic_or_unknown_companions_are_rejected(self):
        for required in (['emil-design-eng'], ['missing-design-skill']):
            catalog = copy.deepcopy(entries())
            catalog['emil-design-eng']['required_skills'] = required
            with self.subTest(required=required), self.assertRaises(Error) as exc:
                checker.companions('emil-design-eng', catalog)
            self.assertEqual(exc.exception.code, 'COMPANION')

    def test_unknown_companion_in_catalog_fails(self):
        data = read_json(self.root / 'catalog/additions.json')
        data['skills']['ui-craft-animate']['required_skills'] = ['not-a-skill']
        write(self.root, 'catalog/additions.json', encoded(data))
        self.assert_code('COMPANION')


class RemovedSkillTests(unittest.TestCase):
    # Owl-Listener/ai-design-skills prompt/AI-product design guides removed on 2026-11-28.
    REMOVED = (
        'chain-of-thought-design', 'constraint-specification', 'context-window-design',
        'conversation-patterns', 'emotional-design', 'feedback-loops', 'few-shot-patterns',
        'frustration-detection', 'generative-ui', 'guardrail-design', 'handoff-protocols',
        'output-quality-rubrics', 'persona-architecture', 'progressive-disclosure',
        'system-prompt-structure', 'task-decomposition', 'template-design',
        'tone-calibration', 'transparency-patterns', 'trust-calibration',
    )
    # Unselected or out-of-scope Skills removed by the owner's 2026-12-10 decision (docs/CATALOG.md).
    REMOVED_2026_12_10 = (
        # TypeUI style presets (bergside/awesome-design-skills).
        'typeui-agentic', 'typeui-ant', 'typeui-artistic', 'typeui-basic', 'typeui-bento', 'typeui-bold',
        'typeui-brutalism', 'typeui-cafe', 'typeui-claude', 'typeui-claymorphism', 'typeui-clean',
        'typeui-codex', 'typeui-colorful', 'typeui-contemporary', 'typeui-corporate', 'typeui-cosmic',
        'typeui-creative', 'typeui-dithered', 'typeui-doodle', 'typeui-dramatic', 'typeui-editorial',
        'typeui-enterprise', 'typeui-expressive', 'typeui-fantasy', 'typeui-fiction', 'typeui-flat',
        'typeui-friendly', 'typeui-futuristic', 'typeui-geometric', 'typeui-glassmorphism', 'typeui-gradient',
        'typeui-immersive', 'typeui-impeccable', 'typeui-levels', 'typeui-lingo', 'typeui-material',
        'typeui-matrix', 'typeui-minimal', 'typeui-modern', 'typeui-mono', 'typeui-neobrutalism', 'typeui-neon',
        'typeui-neumorphism', 'typeui-pacman', 'typeui-paper', 'typeui-perspective', 'typeui-power',
        'typeui-premium', 'typeui-professional', 'typeui-pulse', 'typeui-refined', 'typeui-retro',
        'typeui-riso', 'typeui-roku', 'typeui-sega', 'typeui-shadcn', 'typeui-sketch', 'typeui-skeumorphism',
        'typeui-sleek', 'typeui-spacious', 'typeui-square', 'typeui-stitch', 'typeui-storytelling',
        'typeui-terracotta', 'typeui-tetris', 'typeui-vibrant', 'typeui-vintage',
        # Video/motion, image generation, slide makers, and Stitch/Penpot/Superdesign platform Skills.
        'aftereffects-motion', 'algorithmic-art', 'banana', 'baoyu-article-illustrator', 'baoyu-infographic',
        'baoyu-slide-deck', 'blender-motion', 'canvas-design', 'frontend-slides', 'huashu-design', 'marp-slide',
        'nano-banana', 'penpot-anti-slop', 'penpot-build-screen', 'penpot-foundations',
        'remotion-motion-graphics', 'remotion-production', 'slide-design', 'stitch-enhance-prompt',
        'stitch-generate-design', 'stitch-manage-design-system', 'stitch-react-components', 'superdesign',
        'theme-factory',
        # Stacks no kit or project uses.
        'expo-upgrade', 'kotlin-backend-jpa-entity-mapping', 'kotlin-spring-proxy-compatibility',
        'python-testing-patterns', 'vercel-react-native-skills',
        # Diagram Skills duplicating mermaid-diagrams, which stays.
        'archify', 'diagram-design', 'documd-visuals', 'draw-io',
        # A router Skill, a reviewer that needs a separate model provider, and two the owner declined.
        'ui-skills-root', 'open-code-review', 'component-canvas', 'i-have-adhd',
        # UI direction duplicates after project re-selection; ui-craft is the one UI pack for web surfaces.
        'impeccable', 'ui-ux-pro-max', 'design-taste-frontend', 'frontend-design',
    )

    def test_removed_ids_are_absent_everywhere(self):
        catalog = entries()
        conflicts = (REPO / 'catalog/conflicts.json').read_text()
        kits = ''.join(p.read_text() for p in (REPO / 'kits').glob('*.json'))
        selections = {p.name: read_json(p)['skills'] for p in [REPO / 'global.json', *(REPO / 'projects').glob('*.json')]}
        for name in self.REMOVED + self.REMOVED_2026_12_10:
            with self.subTest(name=name):
                self.assertNotIn(name, catalog)
                self.assertFalse((REPO / 'skills' / name).exists())
                self.assertFalse((REPO / 'sources' / (name + '.json')).exists())
                self.assertNotIn('"' + name + '"', conflicts)
                self.assertNotIn('"' + name + '"', kits)
                self.assertEqual([f for f, skills in selections.items() if name in skills], [])

    def test_no_other_ai_design_skills_snapshot_remains(self):
        origins = {e['origin']['repository'] for e in read_json(REPO / 'catalog/additions.json')['skills'].values()}
        self.assertNotIn('Owl-Listener/ai-design-skills', origins)

    def test_no_typeui_preset_snapshot_remains(self):
        origins = {e['origin']['repository'] for e in read_json(REPO / 'catalog/additions.json')['skills'].values()}
        sources = {read_json(p)['repository'] for p in (REPO / 'sources').glob('*.json')}
        self.assertNotIn('bergside/awesome-design-skills', origins)
        self.assertNotIn('https://github.com/bergside/awesome-design-skills', sources)


class InstructionIndexTests(FixtureCase):
    def test_edited_template_without_index_update_fails(self):
        path = self.root / 'instructions/global/AGENTS.md'
        path.write_text(path.read_text() + '\n- An unreviewed rule.\n')
        self.assert_code('INSTRUCTIONS')

    def test_unindexed_instruction_file_fails(self):
        (self.root / 'instructions/global/EXTRA.md').write_text('extra\n')
        self.assert_code('INSTRUCTIONS')


if __name__ == '__main__':
    unittest.main()


class RegisteredSkillTests(FixtureCase):
    """Skills added later with `veyrix2 library add` live in skills/ + sources/<id>.json, not in catalog/*.json."""

    def register(self, name='fresh-skill', body=None):
        files = {'SKILL.md': body or f'---\nname: {name}\ndescription: A newly registered Skill.\n---\nBody\n', 'LICENSE': 'MIT License\n'}
        for rel, text in files.items():
            write(self.root, f'skills/{name}/{rel}', text)
        record = {'schema': 1, 'id': name, 'repository': 'https://example.invalid/r.git', 'ref': None, 'commit': 'a' * 40,
                  'path': f'skills/{name}', 'license': 'MIT', 'licenseFile': 'LICENSE', 'capabilities': [], 'allowed': [],
                  'added': '2026-12-01T00:00:00Z',
                  'files': {rel: hashlib.sha256(text.encode()).hexdigest() for rel, text in files.items()}}
        write(self.root, f'sources/{name}.json', json.dumps(record))

    def test_registered_skill_passes_and_keeps_quality_fresh(self):
        self.register()
        result = checker.check(self.root)
        self.assertEqual(result['result'], 'PASS')
        self.assertNotIn('fresh-skill', checker.compute_quality(self.root)['skills'])

    def test_unregistered_folder_and_edited_registered_file_fail(self):
        write(self.root, 'skills/stray/SKILL.md', '---\nname: stray\ndescription: d\n---\n')
        self.assert_code('CATALOG', 'neither in the catalog nor registered')
        (self.root / 'skills/stray/SKILL.md').unlink()
        (self.root / 'skills/stray').rmdir()
        self.register()
        write(self.root, 'skills/fresh-skill/SKILL.md', '---\nname: fresh-skill\ndescription: edited\n---\n')
        self.assert_code('HASH', 'fresh-skill/SKILL.md')

    def test_verdict_for_registered_skill_is_accepted_without_a_quality_entry(self):
        self.register()
        write(self.root, 'evals/results/x.json', '{}\n')
        summary = read_json(self.root / 'evals/results/summary.json')
        summary['skills']['fresh-skill'] = {'behavior': 'IMPROVED', 'evidence': 'evals/results/x.json'}
        write(self.root, 'evals/results/summary.json', json.dumps(summary))
        self.assertEqual(checker.check(self.root)['result'], 'PASS')


class UpdatedCatalogSkillTests(FixtureCase):
    """`veyrix2 library update` replaces a preserved curated snapshot: sources/<id>.json then owns its files."""

    def update(self, name, files, commit='b' * 40, drop_quality=True):
        folder = self.root / 'skills' / name
        shutil.rmtree(folder)
        for rel, text in files.items():
            write(self.root, f'skills/{name}/{rel}', text)
        record = read_json(self.root / 'sources' / f'{name}.json')
        record.update({'commit': commit, 'added': '2026-12-08T00:00:00Z',
                       'files': {rel: hashlib.sha256(text.encode()).hexdigest() for rel, text in files.items()}})
        record.pop('updatable', None)
        record.pop('origin', None)
        write(self.root, f'sources/{name}.json', json.dumps(record))
        if drop_quality:
            quality = read_json(self.root / 'catalog/quality.json')
            del quality['skills'][name]
            write(self.root, 'catalog/quality.json', encoded(quality))

    def candidate(self):
        """A preserved external snapshot that has not been updated yet, so the cases hold on any library state."""
        quality = read_json(self.root / 'catalog/quality.json')['skills']
        catalog = read_json(self.root / 'catalog/skills.json')['skills']
        return next(n for n, e in sorted(catalog.items())
                    if e.get('upstream', {}).get('sourceType') == 'external' and not e.get('adapted_files')
                    and read_json(self.root / 'sources' / f'{n}.json')['commit'] == e['upstream']['revision']
                    and n in quality)

    def files(self, name):
        return {'SKILL.md': f'---\nname: {name}\ndescription: Updated upstream Skill.\n---\nNew body\n',
                'LICENSE.source.txt': 'MIT License\n'}

    def test_updated_external_snapshot_passes_against_its_source_record(self):
        before = checker.check(self.root)
        name = self.candidate()
        self.update(name, self.files(name))
        result = checker.check(self.root)
        self.assertEqual(result['result'], 'PASS')
        self.assertEqual(result['updated'], before['updated'] + 1)
        self.assertEqual(result['skills'], before['skills'], 'the reviewed catalog entry stays')
        self.assertNotIn(name, checker.compute_quality(self.root)['skills'])

    def test_edited_file_after_update_fails(self):
        name = self.candidate()
        self.update(name, self.files(name))
        write(self.root, f'skills/{name}/SKILL.md', f'---\nname: {name}\ndescription: edited\n---\n')
        self.assert_code('HASH', f'{name}/SKILL.md')

    def test_update_that_keeps_the_quality_entry_is_stale(self):
        name = self.candidate()
        self.update(name, self.files(name), drop_quality=False)
        self.assert_code('QUALITY')

    def test_updated_addition_counts_its_files_once(self):
        """An addition replaced by `veyrix2 library update` counts its current files, not also its reviewed baseline."""
        quality = read_json(self.root / 'catalog/quality.json')['skills']
        additions = read_json(self.root / 'catalog/additions.json')['skills']
        name = next(n for n, e in sorted(additions.items())
                    if (e.get('intake') or {}).get('kind') == 'preserved' and not e.get('adapted_files')
                    and read_json(self.root / 'sources' / f'{n}.json')['commit'] == checker.catalog_pin(e)
                    and n in quality)
        self.update(name, self.files(name))
        result = checker.check(self.root)
        files = [p for p in (self.root / 'skills').rglob('*') if p.is_file()]
        self.assertEqual(result['files'], len(files))
        self.assertEqual(result['bytes'], sum(p.stat().st_size for p in files))

    def test_adapted_or_wrapped_snapshot_cannot_be_replaced_from_upstream(self):
        for name in ('java-style', 'ui-craft'):
            with self.subTest(name=name):
                self.setUp()
                self.update(name, self.files(name))
                self.assert_code('UPDATED', name)
