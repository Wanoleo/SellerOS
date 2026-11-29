#!/usr/bin/env python3
"""Cross-platform task brief / candidate gate. Not a security boundary."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
os.chdir(ROOT)


def run(args, *, cwd=ROOT, capture=False):
    return subprocess.run(args, cwd=cwd, check=True, text=True,
                          stdout=subprocess.PIPE if capture else None).stdout


def git(*args):
    return run(['git', *args], capture=True).strip()


def stop(message):
    raise SystemExit(message)


def parse(text):
    return {m[1]: (m[2], m[3], bool(re.search(r'^- \[x\] done', m[3], re.M | re.I)))
            for m in re.finditer(r'^### (T-\d+)([^\n]*)\n(.*?)(?=^### |^## |\Z)', text, re.M | re.S)}


def validate(plan, tasks):
    if set(plan) != set(tasks):
        stop('PLAN/backlog ID mismatch')
    visited, visiting = set(), set()
    def visit(t):
        if t in visiting:
            stop('Dependency cycle: '+t)
        if t in visited:
            return
        if t not in plan:
            stop('Unknown dependency: '+t)
        visiting.add(t)
        p = plan[t]
        header = tasks[t][0]
        if p['deps'] != re.findall(r'T-\d+', header.partition('deps:')[2]):
            stop('Dependency mismatch: '+t)
        if p['owner'] not in ('A','B','C') or p['human'] != ('[HUMAN]' in header):
            stop('Invalid owner or human gate: '+t)
        if not p['human'] and not p['checks']:
            stop('Missing check: '+t)
        if p['priority'] != re.search(r'P[012]', header)[0]:
            stop('Priority mismatch: '+t)
        for d in p['deps']:
            visit(d)
        visiting.remove(t)
        visited.add(t)
    for t in plan:
        visit(t)


def check(command):
    args = command['argv'].copy()
    cwd = (ROOT / command['cwd']).resolve()
    if not cwd.is_relative_to(ROOT):
        stop('Check cwd outside repo')
    aliases = {'@python': sys.executable,
               '@venv': str(ROOT / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')),
               '@npm': 'npm.cmd' if os.name == 'nt' else 'npm',
               '@npx': 'npx.cmd' if os.name == 'nt' else 'npx'}
    args[0] = aliases.get(args[0], args[0])
    print('CHECK', command['cwd'], args, flush=True)
    run(args, cwd=cwd)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('task', nargs='?')
    parser.add_argument('--ready', choices=['A','B','C'])
    parser.add_argument('--verify', action='store_true')
    parser.add_argument('--validate-plan', action='store_true')
    opts = parser.parse_args()
    if opts.validate_plan:
        plan = json.loads((ROOT/'tasks/PLAN.json').read_text(encoding='utf-8'))
        tasks = parse((ROOT/'tasks/BACKLOG.md').read_text(encoding='utf-8'))
        validate(plan,tasks)
        print(f'Validated {len(plan)} tasks; dependency graph acyclic')
        return
    if (ROOT/'STOP').exists():
        stop('STOP present; cancel active agent separately')
    base = git('rev-parse','origin/main')
    plan = json.loads(git('show',base+':tasks/PLAN.json'))
    tasks = parse(git('show',base+':tasks/BACKLOG.md'))
    validate(plan,tasks)
    def eligible(t):
        return not tasks[t][2] and not plan[t]['human'] and all(tasks[d][2] for d in plan[t]['deps'])
    if opts.ready:
        for t,p in plan.items():
            if p['owner']==opts.ready and eligible(t):
                print(t,p['priority'])
        return
    t = opts.task
    if t not in plan or not eligible(t):
        stop('Unknown, completed, human-only or dependency-blocked task')
    head = git('rev-parse','HEAD')
    if git('branch','--show-current') != 'task/'+t or head != base:
        stop('Use task branch at fetched origin/main; inspect existing commits or synchronize safely')
    header,body,_ = tasks[t]
    if not opts.verify:
        brief = git('show',base+':docs/LOOP_PROMPT.md') + '\nAssigned '+t+header+'\n'+body
        adapter = os.environ.get('AGENT_ADAPTER')
        if not adapter:
            print(brief)
            print('\nAfter implementation and review/staging: python scripts/iteration.py '+t+' --verify')
            return
        if git('status','--porcelain'):
            stop('Dirty worktree: resume interactively, do not launch fresh adapter')
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'brief.md'
            path.write_text(brief, encoding='utf-8')
            subprocess.run([adapter,t,str(path)],check=True,timeout=int(os.environ.get('AGENT_TIMEOUT_SECONDS','1800')))
        stop('Adapter finished; inspect/stage changes and invoke --verify')
    if not (ROOT/'evidence/tasks'/f'{t}.md').is_file():
        stop('Task evidence missing')
    changed = set(git('diff','--name-only','HEAD').splitlines()+git('ls-files','--others','--exclude-standard').splitlines())
    if any(p in ('AGENTS.md','PROGRESS.md','README.md','CHANGELOG.md') or p.startswith(('docs/','tasks/','scripts/','.github/')) for p in changed):
        stop('Protected paths changed: independent reviewer must inspect and run checks manually before commit')
    if not git('diff','--cached','--name-only') or git('diff','--name-only') or git('ls-files','--others','--exclude-standard'):
        stop('Review and stage intended files only; unstaged changes remain or nothing staged')
    tree = git('write-tree')
    for command in plan[t]['checks']:
        check(command)
    check({'cwd':'.','argv':['@python','scripts/project.py','verify']})
    if (ROOT/'STOP').exists() or git('rev-parse','HEAD') != head or git('branch','--show-current') != 'task/'+t:
        stop('STOP or branch/HEAD changed; inspect')
    if git('write-tree') != tree or git('diff','--name-only') or git('ls-files','--others','--exclude-standard'):
        stop('Candidate changed during verification; inspect and rerun')
    run(['git','commit','-m',t+': candidate'])
    print('Local candidate committed. Human review, push and PR CI required.')


if __name__ == '__main__':
    main()
