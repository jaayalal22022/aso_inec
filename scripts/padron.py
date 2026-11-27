import argparse
import csv
import getpass
import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from unicodedata import normalize
from urllib.request import Request, urlopen

from openpyxl import load_workbook


def read_roster(path):
    members = {}
    duplicates = []
    padded = 0
    with path.open('rb') as source:
        workbook = load_workbook(source, read_only=True, data_only=True)
        try:
            rows = workbook['LISTADO SOCIOS'].iter_rows(values_only=True)
            headers = next(rows)
            if tuple(str(cell).strip() for cell in headers[:3]) != ('ORD.', '# C.C.', 'APELLIDOS Y NOMBRES'):
                raise ValueError('Se esperan ORD., # C.C. y APELLIDOS Y NOMBRES en las primeras tres columnas.')
            for line, row in enumerate(rows, 2):
                order, raw_id, raw_name = row[:3]
                if all(cell is None for cell in (order, raw_id, raw_name)):
                    continue
                cedula = str(raw_id).strip()
                name = ' '.join(str(raw_name or '').split())
                if not re.fullmatch(r'[0-9]{9,10}', cedula) or not name:
                    raise ValueError(f'Cédula o nombre inválido en la fila {line}.')
                padded += len(cedula) == 9
                cedula = cedula.zfill(10)
                if cedula in members:
                    earlier = members[cedula]
                    if normalize('NFC', earlier['name']).casefold() != normalize('NFC', name).casefold():
                        raise ValueError(f'La misma cédula figura con nombres distintos en las filas {earlier["line"]} y {line}.')
                    duplicates.append((earlier['line'], line))
                    continue
                members[cedula] = {'order': order, 'name': name, 'line': line}
        finally:
            workbook.close()
    if not members:
        raise ValueError('El archivo no contiene socios.')
    return members, duplicates, padded


def get_secret():
    value = os.environ.get('ASO_SECRET') or getpass.getpass('ASO_SECRET (entrada oculta): ')
    if not re.fullmatch(r'[0-9a-fA-F]{64}', value):
        raise ValueError('ASO_SECRET debe tener 64 caracteres hexadecimales.')
    return bytes.fromhex(value)


def digest(secret, purpose, value):
    return hmac.new(secret, f'{purpose}:{value}'.encode(), hashlib.sha256).hexdigest()


def safe_csv(value):
    text = str(value if value is not None else '')
    return "'" + text if text.lstrip().startswith(('=', '+', '-', '@', '\t', '\r')) else text


def write_csv(path, header, rows):
    with path.open('x', encoding='utf-8-sig', newline='') as stream:
        writer = csv.writer(stream)
        writer.writerow(header)
        writer.writerows(tuple(safe_csv(cell) for cell in row) for row in rows)


def prepare(members, secret, out):
    if out.exists():
        raise ValueError('Elige una carpeta privada de salida nueva para evitar sobrescribir archivos.')
    out.mkdir(mode=0o700, parents=True)
    hashes = [digest(secret, 'member', cedula) for cedula in members]
    with (out / 'cargar_padron.sql').open('x', encoding='utf-8') as stream:
        values = ',\n'.join(f"  ('{value}')" for value in hashes)
        stream.write('insert into public.aso_socios (member_hash) values\n' + values
                     + '\non conflict (member_hash) do nothing;\n')
    print('Generado cargar_padron.sql en la carpeta privada indicada.')


def download_choices(url):
    if not re.fullmatch(r'https://[A-Za-z0-9.-]+\.supabase\.co/?', url):
        raise ValueError('Usa la URL HTTPS de tu proyecto Supabase (…supabase.co).')
    secret = os.environ.get('SUPABASE_SECRET_KEY') or getpass.getpass('SUPABASE_SECRET_KEY (entrada oculta): ')
    if not secret.startswith('sb_secret_'):
        raise ValueError('Usa una clave secreta de Supabase que comience por sb_secret_.')
    by_hash = {}
    offset = 0
    while True:
        endpoint = url.rstrip('/') + '/rest/v1/aso_socios'
        query = f'?select=member_hash,gift_id,updated_at&order=member_hash&limit=500&offset={offset}'
        request = Request(endpoint + query, headers={'apikey': secret})
        with urlopen(request, timeout=12) as response:
            batch = json.load(response)
        by_hash.update((entry['member_hash'], entry) for entry in batch)
        if len(batch) < 500:
            return by_hash
        offset += len(batch)


def report(members, secret, url, out):
    entries = download_choices(url)
    if not entries:
        raise ValueError('La base está vacía. Ejecuta primero la carga del padrón.')
    catalog_code = 'import { gifts } from "./public/catalogo.js"; console.log(JSON.stringify(gifts));'
    project = Path(__file__).resolve().parents[1]
    gifts = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', catalog_code], cwd=project))
    titles = {gift['id']: gift['title'] for gift in gifts}
    rows = []
    matched = 0
    for cedula, member in members.items():
        entry = entries.get(digest(secret, 'member', cedula))
        matched += entry is not None
        gift = entry.get('gift_id') if entry else None
        rows.append((member['order'], member['name'], titles.get(gift, ''),
                     'Registró' if gift else 'Pendiente' if entry else 'Sin habilitar',
                     entry.get('updated_at') if entry else None))
    if not matched:
        raise ValueError('El Excel o ASO_SECRET no coincide con el padrón de Supabase.')
    write_csv(out, ('Orden', 'Socio', 'Obsequio', 'Estado', 'Última actualización UTC'), rows)
    print(f'Reporte privado generado. Socios del Excel habilitados en Supabase: {matched} de {len(members)}.')


def main():
    parser = argparse.ArgumentParser(description='Preparación local del padrón y reporte de obsequios.')
    parser.add_argument('accion', choices=['revisar', 'preparar', 'reporte'])
    parser.add_argument('excel', type=Path)
    parser.add_argument('--salida', type=Path, help='Carpeta nueva para preparar, archivo CSV nuevo para reporte.')
    parser.add_argument('--url', default=os.environ.get('SUPABASE_URL', ''))
    args = parser.parse_args()
    if args.accion != 'revisar' and not args.salida:
        parser.error('Indica --salida en una ubicación privada fuera del repositorio.')
    try:
        members, duplicates, padded = read_roster(args.excel)
        print(f'Socios únicos: {len(members)}. Filas duplicadas omitidas: {len(duplicates)}. Ceros iniciales restaurados: {padded}.')
        for first, duplicate in duplicates:
            print(f'Filas {first} y {duplicate}: mismo socio. Se conserva la primera.')
        if args.accion == 'preparar':
            prepare(members, get_secret(), args.salida)
        elif args.accion == 'reporte':
            report(members, get_secret(), args.url, args.salida)
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        print(f'No se completó la operación. {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
