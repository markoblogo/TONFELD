#!/usr/bin/env python3
"""Bounded adapter over the installed Framewright project library, under its lock."""
import hashlib
import json
from pathlib import Path
import runpy
import re
import sys


def inspection_files(packet, packet_path, source):
    root = packet_path.parent
    if str(packet_path) != str(Path(sys.argv[5]).absolute()) or not packet_path.is_file():
        raise ValueError('Symlinked inspection root refused')
    if packet.get('source', {}).get('sha256') != source['sha256'] or packet['source'].get('subject') != source['subject']:
        raise ValueError('SOURCE_CHANGED: inspection source pin differs')
    if not re.fullmatch(r'[a-f0-9]{64}', packet.get('inspectionId', '')) or packet.get('coverage') != 'sampled-frames' or packet.get('continuousViewing') is not False or packet.get('audioObserved') is not False:
        raise ValueError('Invalid inspection contract')
    times, requests, files = packet.get('timesSec', []), packet.get('requests', []), packet.get('files', [])
    if not 1 <= len(times) <= 48 or len(requests) != len(times) or not 2 <= len(files) <= 51:
        raise ValueError('Invalid inspection selection')
    roles = set()
    rows = []
    for row in files:
        role = row['role']
        if not re.fullmatch(r'(frame-\d{6}|sheet-0[1-3])', role) or role in roles or row['path'] != role + '.png':
            raise ValueError('Invalid inspection output path/role')
        roles.add(role)
        file = root / row['path']
        if file.is_symlink() or file.resolve(strict=True) != file or not file.is_file() or file.stat().st_size != row['bytes']:
            raise ValueError('Invalid inspection output/symlink')
        if not isinstance(row['width'], int) or not isinstance(row['height'], int) or row['width'] <= 0 or row['height'] <= 0:
            raise ValueError('Invalid image dimensions')
        rows.append({**row, 'path': str(file), 'kind': 'review-frame' if role.startswith('frame-') else 'review-preview'})
    for index, row in enumerate(requests):
        if row.get('subject') != source['subject'] or row.get('materialRevision') != source['sha256']:
            raise ValueError('SOURCE_CHANGED: request is bound to another source')
        if row['requestIndex'] != index or row['requestedTimeSec'] != times[index] or row['file'] != f"frame-{row['frameIndex']:06d}.png" or row['sheet'] != f'sheet-{index // 16 + 1:02d}.png' or row['cell'] != index % 16:
            raise ValueError('Invalid request-frame correspondence')
        if row['file'][:-4] not in roles or row['sheet'][:-4] not in roles:
            raise ValueError('Missing inspection image')
    expected_roles = {r['file'][:-4] for r in requests} | {r['sheet'][:-4] for r in requests}
    if roles != expected_roles:
        raise ValueError('Unexpected inspection files')
    return rows


def main():
    cli, action, project = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]).resolve(strict=True)
    if project.stat().st_size > 32 * 1024 * 1024:
        raise ValueError('Project manifest exceeds adapter limit')
    lib = runpy.run_path(str(cli))
    for key in ['locked', 'load', 'save', 'file_record', 'retain', 'event', 'JOURNAL']:
        if key not in lib:
            raise ValueError('Unsupported Framewright project library')
    journal = lib['JOURNAL']

    def descriptor(data, subject, verify=False):
        pin = journal['pin'](data, subject)
        file = (project.parent / pin['path']).resolve()
        if verify and lib['file_record'](file, project.parent) != pin:
            raise ValueError('SOURCE_CHANGED: retained source bytes no longer match their pin')
        return {'subject': subject, 'file': str(file), 'name': file.name, 'sha256': pin['sha256'], 'bytes': pin['bytes']}

    if action == 'status':
        data = lib['load'](project)
        if data['schema_version'] != 2:
            raise ValueError('Schema 2 is required; migration remains explicit in Framewright')
        subjects = ['input:' + key for key in data['inputs']]
        subjects += ['output:' + key for key, row in data['artifacts'].items() if row.get('file')]
        print(json.dumps({'project': str(project), 'goal': data.get('project', {}).get('goal', ''),
                          'sources': [descriptor(data, subject) for subject in subjects]}))
        return
    subject = sys.argv[4]
    with lib['locked'](project):
        data = lib['load'](project)
        if data['schema_version'] != 2:
            raise ValueError('Schema 2 is required')
        source = descriptor(data, subject, verify=True)
        if action == 'inspect':
            print(json.dumps(source))
            return
        if action != 'exchange':
            raise ValueError('Unknown adapter action')
        packet_path = Path(sys.argv[5]).resolve(strict=True)
        if packet_path.stat().st_size > 4 * 1024 * 1024:
            raise ValueError('Review packet exceeds adapter limit')
        raw = packet_path.read_bytes()
        packet = json.loads(raw)
        schema = packet.get('schema')
        inspection = schema == 'tonfeld-inspection/1'
        if not inspection and (schema not in {'tonfeld-review/1', 'tonfeld-review/2'} or packet.get('materialRevision') != source['sha256'] or packet.get('subject') != subject):
            raise ValueError('SOURCE_CHANGED: packet is for a different retained source revision')
        dependencies = [subject]
        if schema == 'tonfeld-review/2':
            comparison = packet['comparison']
            pins = comparison['pins']
            dependencies = [pins[side]['subject'] for side in ['A', 'B']]
            if len(set(dependencies)) != 2 or subject != pins[comparison['activeSide']]['subject']:
                raise ValueError('Invalid comparison subjects')
            for side in ['A', 'B']:
                actual_source = descriptor(data, pins[side]['subject'], verify=True)
                if actual_source['sha256'] != pins[side]['sha256'] or comparison['materials'][side]['revision'] != pins[side]['sha256']:
                    raise ValueError('SOURCE_CHANGED: comparison pin no longer matches')
            checks = comparison.get('verifications', [])
            if len(checks) > 100:
                raise ValueError('Comparison verification limit')
            for check in checks:
                if check['pins'] != pins or check['noteSnapshot']['materialRevision'] != pins['A']['sha256'] or check['result'] not in {'fixed', 'not-fixed', 'unclear'} or not check['actor'].strip() or not check['comment'].strip():
                    raise ValueError('Invalid explicit verification')
        signature = hashlib.sha256(raw).hexdigest()
        prefix = 'tonfeld-inspection:' + packet['inspectionId'] if inspection else 'tonfeld:' + packet['sessionId'] + ':' + signature[:16]
        files = [{'role': 'packet', 'path': str(packet_path), 'sha256': signature, 'kind': 'review-report'}] + (inspection_files(packet, packet_path, source) if inspection else packet.get('files', []))
        def valid_role(role):
            return role in {'packet', 'frame', 'audio', 'video', 'receipt'} or inspection and re.fullmatch(r'(frame-\d{6}|sheet-0[1-3])', role) or schema == 'tonfeld-review/2' and re.fullmatch(r'v-[a-f0-9-]{36}-(a|b|receipt)', role)
        if len(files) > (52 if inspection else 305 if schema == 'tonfeld-review/2' else 5) or any(not valid_role(row['role']) for row in files) or len({row['role'] for row in files}) != len(files):
            raise ValueError('Invalid review file roles')
        for row in files:
            actual = lib['file_record'](Path(row['path']), project.parent)
            if actual['sha256'] != row['sha256']:
                raise ValueError('OUTPUT_CHANGED: review file differs from its export hash')
            identity = prefix + ':' + row['role']
            previous = data['artifacts'].get(identity)
            if previous and previous.get('file') != actual:
                raise ValueError('Review identity collision; no overwrite allowed')
        ids = [prefix + ':' + row['role'] for row in files]
        if any(row['subject'] == 'output:' + ids[0] and all(row['pins'].get(dep) == journal['pin'](data, dep) for dep in dependencies) for row in data['journal']):
            print(json.dumps({'packetId': ids[0], 'artifactIds': ids, 'unchanged': True}))
            return
        for row, identity in zip(files, ids):
            if identity not in data['artifacts']:
                data['artifacts'][identity] = {'kind': row['kind'], 'scene': None, 'file': None}
                lib['event'](data, 'declare_artifact', identity=identity, kind=row['kind'])
            lib['retain'](data, project.parent, identity, Path(row['path']), False, False)
        entry = journal['append'](data, 'output:' + ids[0], 'technical', 'pending', 'tonfeld-studio',
                                  'operator_observation', 'STUDIO inspection: sampled frames prepared; viewing not asserted; no creative/listening acceptance.' if inspection else 'STUDIO review packet: version-bound notes and ranges; no creative/listening acceptance.',
                                  None, dependencies)
        lib['event'](data, 'observe', entry=entry['id'])
        for dependency in dependencies:
            descriptor(data, dependency, verify=True)
        if inspection:
            inspection_files(packet, packet_path, source)
            for row in files:
                if lib['file_record'](Path(row['path']), project.parent)['sha256'] != row['sha256']:
                    raise ValueError('OUTPUT_CHANGED: inspection changed before save')
        lib['save'](project, data)
        print(json.dumps({'packetId': ids[0], 'artifactIds': ids, 'observationId': entry['id'], 'unchanged': False}))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
