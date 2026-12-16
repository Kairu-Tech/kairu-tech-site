'use strict';
(() => {
  const core = window.KairuImport;
  const fields = [
    [
      'name',
      'Nombre de cuenta',
      'cuenta',
      'empresa',
      'cliente',
      'entidad',
      'organismo',
      'company',
      'razón social',
      'account',
    ],
    [
      'firstName',
      'Nombre del contacto',
      'nombre',
      'contacto',
      'nombre completo',
      'nombre y apellidos',
      'contact',
      'first name',
    ],
    ['lastName', 'Apellidos', 'apellido', 'last name'],
    ['role', 'Cargo', 'puesto', 'job title'],
    ['email', 'Email', 'correo', 'correo electrónico', 'e-mail'],
    ['phone', 'Teléfono fijo', 'teléfono', 'fijo', 'phone'],
    ['mobile', 'Teléfono móvil', 'móvil', 'celular', 'mobile'],
    ['website', 'Web', 'url', 'website'],
    ['country', 'País', 'country'],
    ['region', 'Región', 'comunidad autónoma'],
    ['province', 'Provincia'],
    ['municipality', 'Municipio', 'ciudad', 'localidad'],
    ['address', 'Dirección', 'domicilio'],
    ['sector', 'Sector', 'actividad'],
    ['entityType', 'Tipo de entidad', 'tipo de organismo'],
    ['department', 'Departamento', 'área'],
    ['accountRole', 'Tipo de cuenta'],
    ['channelType', 'Canal comercial', 'canal'],
    ['potentialUsers', 'Usuarios potenciales', 'potencial'],
    ['contactSource', 'Origen del contacto', 'origen', 'fuente'],
    ['notes', 'Notas', 'observaciones'],
    ['priority', 'Prioridad'],
    ['project', 'Proyecto', 'project'],
  ];
  addEventListener('crm-locked', () => {
    s = null;
    dlg?.close();
    dlg?.replaceChildren();
  });
  const personKeys = ['firstName', 'lastName', 'role', 'email', 'phone', 'mobile'];
  const accountKeys = fields.map((f) => f[0]).filter((k) => !personKeys.includes(k) && k !== 'project');
  const norm = (x) =>
    relationshipNormalize(x)
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const key = (x) =>
    norm(x).replace(
      /^(ayto|ayuntamiento|municipalidad|ajuntament|concello|ayunt) (de |del |d )?/,
      'ayuntamiento ',
    );
  const phone = (x) =>
    String(x || '')
      .replace(/[\s().-]/g, '')
      .replace(/^00/, '+')
      .replace(/^'\+/, '+');
  const blocked = (d) =>
    d.generalStatus === 'No contactar' ||
    d.prospectStatus === 'No contactar' ||
    d.commercialOpenness === 'No desea recibir nuevas propuestas' ||
    d.emailCampaignStatus === 'No enviar / Baja';
  const pick = (d, keys) => Object.fromEntries(keys.map((k) => [k, d[k] || '']));
  const groups = {
    all: 'Filas',
    fresh: 'Cuentas nuevas',
    old: 'Cuentas existentes',
    link: 'Vincular al proyecto',
    add: 'Contactos nuevos',
    known: 'Contactos existentes',
    dup: 'Duplicados',
    missing: 'Incompletas',
    bad: 'Errores',
    review: 'Revisar',
    skip: 'Omitidas',
    ok: 'Seleccionadas',
  };
  let s, dlg;
  const btn = (a, t, i = '') =>
    '<button type="button" data-di="' + a + '" data-i="' + esc(i) + '">' + esc(t) + '</button>';
  const choices = (id, list, v) => '<select id="di-' + id + '">' + opts(list, v) + '</select>';
  const rpc = (action, args = {}) =>
    crmConnection.request('rpc/kt_directory_import', {
      method: 'POST',
      body: JSON.stringify({ p_action: action, ...args }),
    });
  function mapSheet() {
    const raw = s.sheets[s.sheet].rows;
    const guess = (row) =>
      Object.fromEntries(
        fields.map(([k, ...names]) => [k, row.findIndex((x) => names.some((n) => norm(x) === norm(n)))]),
      );
    const scores = raw.slice(0, 10).map((r) => Object.values(guess(r)).filter((i) => i >= 0).length);
    const start = Math.max(0, scores.indexOf(Math.max(...scores)));
    const t = (s.table = core.grid(raw.slice(start)));
    t.data.forEach((r) => (r.row += start));
    if (!t.data.length || JSON.stringify(t.data).length > 1000000)
      throw Error('Hoja vacía o demasiado grande. Divide el archivo.');
    s.storage = 'kt.mapping.1.' + JSON.stringify(t.headers.map(norm));
    s.map = guess(t.headers);
    try {
      Object.assign(s.map, JSON.parse(localStorage.getItem(s.storage)));
    } catch {}
    s.items = null;
  }
  function prepare() {
    if (!s.table) throw Error('Selecciona una hoja válida.');
    if (s.map.name < 0) throw Error('Asigna la columna de cuenta.');
    const used = Object.values(s.map).filter((i) => i >= 0);
    if (new Set(used).size !== used.length) throw Error('Cada columna solo puede asignarse una vez.');
    try {
      if ($('di-remember').checked) localStorage.setItem(s.storage, JSON.stringify(s.map));
      else localStorage.removeItem(s.storage);
    } catch {}
    s.items = s.table.data.map(({ row, cells }) => {
      const d = Object.fromEntries(fields.map(([k]) => [k, String(cells[s.map[k]] ?? '').trim()]));
      let split = false;
      if (!d.role && /\s[-–|·]\s/.test(d.firstName)) {
        const [n, ...rest] = d.firstName.split(/\s[-–|·]\s/);
        d.firstName = n;
        d.role = rest.join(' ');
        split = true;
      }
      if (!d.lastName && /^[^,]+,[^,]+$/.test(d.firstName)) {
        [d.lastName, d.firstName] = d.firstName.split(/,\s*/, 2);
        split = true;
      } else if (!d.lastName && /^\S+\s+\S+$/.test(d.firstName)) {
        [d.firstName, d.lastName] = d.firstName.split(/\s+/);
        split = true;
      }
      return { d, row, split };
    });
    s.filter = 'all';
    s.page = 0;
    s.step = 3;
  }
  function plan() {
    const dir = directoryState,
      seen = new Map(),
      batch = new Map(),
      counted = new Set();
    const people = directoryRelationships()
      .filter((r) => r.kind === 'contact' && outreachBlocked(r))
      .map((r) => r.directoryContactId);
    const legacy = rows.flatMap((r) =>
      ['client', 'opportunity'].includes(r.data.kind) ? readStoredContacts(r.data) : [],
    );
    const list = s.items.map((item) => {
      const { row, d } = item,
        tags = ['all'],
        r = { item, row, d, tags, options: [], msg: '', id: '', confirmable: false };
      const stop = (tag, msg) => {
        tags.push(tag, 'skip');
        r.msg = msg;
        return r;
      };
      d.email = normalizeContactEmail(d.email);
      d.phone = phone(d.phone);
      d.mobile = phone(d.mobile);
      if (['partner', 'distribuidor', 'colaborador'].includes(norm(d.accountRole))) d.accountRole = 'Partner / distribuidor';
      for (const k of ['priority', 'channelType', 'accountRole'])
        d[k] = core.enums[k].find((v) => norm(v) === norm(d[k])) || d[k];
      if (item.skip) return stop('manual', 'Omitida por ti');
      if (!key(d.name)) return stop('missing', 'Falta la cuenta');
      if (
        d.email &&
        s.items.some(
          (other) =>
            other !== item &&
            !other.skip &&
            normalizeContactEmail(other.d.email) === d.email &&
            key(other.d.name) !== key(d.name),
        )
      ) {
        tags.push('dup');
        return stop('review', 'Correo en varias cuentas. Omite la fila incorrecta');
      }
      if (d.project && ![s.project, s.id].some((p) => norm(p) === norm(d.project)))
        return stop('review', 'Proyecto distinto al destino');
      if (Object.values(d).some((x) => x.length > 2000) || d.name.length > 200)
        return stop('bad', 'Texto demasiado largo');
      if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return stop('bad', 'Correo incorrecto');
      if ([d.phone, d.mobile].some((x) => x && !/^\+?\d{6,15}$/.test(x)))
        return stop('bad', 'Revisa el teléfono');
      if (d.potentialUsers && !/^\d{1,8}$/.test(d.potentialUsers))
        return stop('bad', 'Potencial entero de hasta 8 cifras');
      for (const k of ['priority', 'channelType', 'accountRole'])
        if (d[k] && !core.enums[k].includes(d[k]))
          return stop('bad', 'Revisa ' + fields.find((f) => f[0] === k)[1]);
      const has = personKeys.some((k) => d[k]);
      if (has && !d.email && !(d.firstName && (d.phone || d.mobile)))
        return stop('missing', 'Falta email o nombre con teléfono');
      const matches = (r.options = dir.accounts.filter((a) => key(a.data.name) === key(d.name)));
      if (matches.length === 1 && item.choice && item.choice !== matches[0].id)
        return stop('review', 'Revisa de nuevo el vínculo');
      const a = matches.find((x) => x.id === item.choice) || (matches.length === 1 ? matches[0] : null);
      if (
        matches.length &&
        !item.choice &&
        (matches.length > 1 ||
          ['country', 'province', 'municipality', 'department'].some(
            (k) => a.data[k] && d[k] && norm(d[k]) !== norm(a.data[k]),
          ))
      )
        return stop('review', 'Elige la cuenta correcta');
      if (a && blocked(a.data)) return stop('review', 'Cuenta bloqueada');
      const links = dir.links.filter((l) => a && l.active !== false && l.accountId === a.id);
      const records = rows.filter(
        (x) =>
          x.data.kind === 'client' &&
          x.data.project === s.project &&
          (links.some((l) => l.recordId === x.data.id) || (a && x.data.directoryAccountId === a.id)),
      );
      if (
        records.length > 1 ||
        rows.some(
          (x) =>
            x.data.kind === 'client' &&
            key(x.data.name) === key(d.name) &&
            (!a || (x.data.project === s.project && !records.includes(x))),
        )
      )
        return stop('review', 'Ficha sin vínculo inequívoco');
      const old = records[0],
        id = a?.id || key(d.name);
      r.id = id;
      tags.push(a ? 'old' : 'fresh');
      if (a && !old) tags.push('link');
      const candidates = has
        ? dir.contacts.filter((c) =>
            d.email
              ? normalizeContactEmail(c.data.email) === d.email
              : c.account_id === a?.id &&
                [phone(c.data.phone), phone(c.data.mobile)].some((n) => n && [d.phone, d.mobile].includes(n)),
          )
        : [];
      const c = candidates[0];
      if (c) {
        tags.push('known');
        if (candidates.length > 1 || c.account_id !== a?.id || blocked(c.data) || people.includes(c.id)) {
          tags.push('dup');
          return stop('review', 'Contacto bloqueado, ambiguo o de otra cuenta');
        }
        if (
          !d.email &&
          norm(c.data.name || [c.data.firstName, c.data.lastName].join(' ')) !==
            norm([d.firstName, d.lastName].join(' '))
        )
          return stop('review', 'Teléfono compartido');
        if (old && links.some((l) => l.recordId === old.data.id && l.contactId === c.id))
          return stop('dup', 'Contacto ya vinculado');
      } else if (d.email && legacy.some((p) => normalizeContactEmail(p.email) === d.email))
        return stop('review', 'Correo en ficha antigua');
      const signature = d.email || id + '|' + (d.mobile || d.phone);
      if (has && seen.has(signature)) {
        if (seen.get(signature) !== id) {
          tags.push('dup');
          return stop('review', 'Email en varias cuentas del archivo');
        }
        return stop('dup', 'Contacto repetido en el archivo');
      }
      if (old && !has) return stop('dup', 'Cuenta ya vinculada');
      if (old && (old.data.raw || old.data.contact) && !old.data.contacts.length)
        return stop('review', 'Revisa la ficha antigua antes de añadir contactos');
      if (old && blocked(old.data)) return stop('review', 'Ficha bloqueada');
      const account = pick(d, accountKeys);
      let g = batch.get(id);
      if (
        g &&
        !old &&
        accountKeys.some(
          (k) =>
            k !== 'name' &&
            k !== 'notes' &&
            k !== 'contactSource' &&
            g.account[k] &&
            account[k] &&
            norm(g.account[k]) !== norm(account[k]),
        )
      )
        return stop('review', 'Datos distintos para una misma cuenta');
      if (g && !has) return stop('dup', 'Cuenta repetida');
      if (((a && !old) || c || item.split || (has && !d.email)) && !item.approved) {
        r.confirmable = true;
        return stop(
          'review',
          [
            a && !old ? 'Vincular cuenta' : '',
            c ? 'Reutilizar contacto' : '',
            item.split ? 'Comprobar nombre y cargo' : '',
            has && !d.email ? 'Sin email' : '',
          ]
            .filter(Boolean)
            .join(' · '),
        );
      }
      if (!g) {
        g = { account, aid: a?.id, av: a?.version, rid: old?.data.id, version: old?.version, contacts: [] };
        batch.set(id, g);
      } else for (const k of accountKeys) if (!g.account[k]) g.account[k] = account[k];
      if (has) {
        seen.set(signature, id);
        if (!c) tags.push('add');
        g.contacts.push(
          c
            ? { cid: c.id, version: c.version }
            : { ...pick(d, [...personKeys, 'department', 'contactSource', 'notes']) },
        );
      }
      tags.push('ok');
      r.msg =
        (old ? 'Añadir contacto' : a ? 'Vincular' : 'Crear cuenta') + (c ? ' · contacto existente' : '');
      return r;
    });
    const counts = Object.fromEntries(
      Object.keys(groups).map((k) => [
        k,
        list.filter((r) => {
          if (!r.tags.includes(k)) return false;
          if (!['fresh', 'old', 'link'].includes(k)) return true;
          if ((k !== 'old' && !r.tags.includes('ok')) || counted.has(k + r.id)) return false;
          counted.add(k + r.id);
          return true;
        }).length,
      ]),
    );
    return { list, counts, batch: [...batch.values()] };
  }
  function csv(data, name, extra = []) {
    const matrix = [
      [...fields.map((f) => f[1]), ...extra],
      ...data.map((d) => [...fields.map(([k]) => d[k]), ...extra.map((k) => d[k])]),
    ];
    downloadContactsCsv(matrix.map((r) => r.map(csvSafeCell).join(';')).join('\r\n'), name + '.csv');
  }
  function exports() {
    const result = [];
    for (const a of directoryState.accounts) {
      const links = directoryState.links.filter((l) => l.accountId === a.id && l.active !== false);
      const contacts = directoryState.contacts.filter((c) => c.account_id === a.id);
      const records = rows.filter(
        (x) =>
          x.data.kind === 'client' &&
          (x.data.directoryAccountId === a.id || links.some((l) => l.recordId === x.data.id)),
      );
      const used = new Set();
      function add(d, c, project) {
        const p = c?.data || {},
          base = { ...a.data, ...d };
        result.push({
          ...base,
          ...pick(p, personKeys),
          firstName: p.firstName || (!p.lastName ? p.name : ''),
          department: p.department || base.department,
          contactSource: p.contactSource || base.contactSource,
          notes: p.notes || base.notes,
          project,
          accountRole: d.kind === 'client' ? roleLabel(d) : base.accountRole,
          Estado: d.kind === 'client' ? situation(d) : 'Sin clasificar',
          Bloqueo: blocked(p) || blocked(base) || blocked(a.data) ? 'No contactar' : '',
        });
        if (c) used.add(c.id);
      }
      for (const { data: d } of records) {
        const related = contacts.filter(
          (c) =>
            links.some((l) => l.recordId === d.id && l.contactId === c.id) ||
            contactProjectName(c.data.assignedProjectId) === d.project,
        );
        if (!related.length) add(d, null, d.project);
        related.forEach((c) => add(d, c, d.project));
      }
      for (const c of contacts)
        if (!used.has(c.id)) {
          const names = new Set(
            [
              contactProjectName(c.data.assignedProjectId),
              ...links.filter((l) => l.contactId === c.id).map((l) => l.project),
            ].filter(Boolean),
          );
          if (!names.size) names.add('');
          names.forEach((p) => add({}, c, p));
        }
      if (!records.length && !contacts.length) add({}, null, '');
    }
    return result;
  }
  function preview() {
    const { list, counts } = plan(),
      filtered = list.filter((r) => r.tags.includes(s.filter));
    s.page = Math.min(s.page, Math.max(0, Math.ceil(filtered.length / 20) - 1));
    return (
      '<p>' +
      Object.entries(groups)
        .map(([k, t]) => btn('filter', t + ' · ' + counts[k], k))
        .join('') +
      '</p>' +
      '<h3>' +
      groups[s.filter] +
      ' · ' +
      filtered.length +
      ' filas</h3>' +
      btn('reject', 'CSV de omitidas y pendientes') +
      (s.step === 3 ? btn('allnames', 'Aceptar separaciones de nombre y cargo') : '') +
      '<div class="scroll"><table><thead><tr><th>Fila</th><th>Cuenta · contacto</th><th>Destino</th><th>Acción</th></tr></thead><tbody>' +
      filtered
        .slice(s.page * 20, s.page * 20 + 20)
        .map(
          (r) =>
            '<tr><td>' +
            r.row +
            '</td><td>' +
            esc(r.d.name) +
            '<br>' +
            esc([...personKeys.map((k) => r.d[k])].filter(Boolean).join(' · ')) +
            '</td><td>' +
            esc(r.msg) +
            '</td><td>' +
            btn('edit', 'Revisar', r.row) +
            btn('skip', r.item.skip ? 'Recuperar' : 'Omitir', r.row) +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table></div>' +
      (s.page ? btn('prev', 'Anterior') : '') +
      (filtered.length > (s.page + 1) * 20 ? btn('next', 'Más filas') : '') +
      (s.step === 3
        ? '<p>' + btn('back', 'Mapeo') + btn('class', 'Confirmar selección') + '</p>'
        : '<label>Solo para fichas nuevas ' +
          choices(
            'status',
            [
              ['', 'Prospección · sin estado de cliente'],
              ['Actual', 'Cliente actual · sin licencias'],
            ],
            s.status,
          ) +
          '</label><p>Sin oportunidades ni envíos. Las cuentas existentes conservan sus datos. Solo se añadirán contactos. Se omiten ' +
          counts.skip +
          ' filas.</p>' +
          btn('review', 'Volver') +
          (counts.ok ? btn('save', 'Importar ' + counts.ok + ' filas') : ''))
    );
  }
  function draw() {
    let body = '';
    const title = [
      '',
      'Proyecto y archivo',
      'Relacionar columnas',
      'Revisar coincidencias',
      'Confirmar importación',
      'Resultado',
      'Historial',
      'Exportar directorio',
    ][s.step];
    if (s.edit) {
      const { item, options = [] } = s.edit;
      body =
        '<h3>Fila ' +
        item.row +
        '</h3><div class="fields">' +
        fields
          .map(
            ([k, t]) =>
              '<label>' +
              esc(t) +
              (core.enums[k] && k !== 'project'
                ? choices(k, [['', 'Sin valor'], ...core.enums[k]], item.d[k])
                : '<textarea id="di-' + k + '">' + esc(item.d[k]) + '</textarea>') +
              '</label>',
          )
          .join('') +
        '</div>' +
        (options.length
          ? '<label>Vincular a ' +
            choices(
              'choice',
              [
                ['', 'Automático'],
                ...options.map((a) => [
                  a.id,
                  [a.data.name, a.data.country, a.data.province, a.data.department, a.id.slice(0, 8)]
                    .filter(Boolean)
                    .join(' · '),
                ]),
              ],
              item.choice,
            ) +
            '</label>'
          : '') +
        btn('cancel', 'Cancelar') +
        btn('apply', 'Aceptar datos y vínculos de esta fila');
    } else if (s.step === 1) {
      body =
        '<p>Una fila por contacto o cuenta. Máximo 500 filas, 50 columnas y 5 MB. No incluyas datos de bajas como altas nuevas.</p>' +
        btn('xlsx', 'Plantilla Excel') +
        btn('csv', 'Plantilla CSV') +
        btn('history', 'Historial y deshacer') +
        btn('export', 'Exportar directorio') +
        '<div class="fields"><label>Proyecto' +
        choices('project', [['', 'Seleccionar'], ...contactProjectOptions()], s.id) +
        '</label><label>Origen del lote<input id="di-source" maxlength="160" value="' +
        esc(s.source) +
        '"></label><label>Excel o CSV<input id="di-file" type="file" accept=".xlsx,.csv,.tsv"></label></div>' +
        btn('read', 'Leer archivo');
    } else if (s.step === 2) {
      body =
        esc(s.file) +
        ' · ' +
        s.table.data.length +
        ' filas<label>Hoja' +
        choices(
          'sheet',
          s.sheets.map((x, i) => [String(i), x.name]),
          String(s.sheet),
        ) +
        '</label><div class="fields">' +
        fields
          .map(
            ([k, t]) =>
              '<label>' +
              esc(t) +
              choices(
                k,
                [['-1', 'Sin columna'], ...s.table.headers.map((h, i) => [String(i), h])],
                String(s.map[k]),
              ) +
              '</label>',
          )
          .join('') +
        '</div><label><input id="di-remember" type="checkbox" checked> Recordar encabezados y mapeo en este navegador</label>' +
        btn('start', 'Cambiar archivo') +
        btn('prepare', 'Revisar');
    } else if (s.step === 3 || s.step === 4) body = preview();
    else if (s.step === 7)
      body =
        '<div class="fields">' +
        ['project', 'country', 'Estado', 'sector']
          .map(
            (k, i) =>
              '<label>' +
              ['Proyecto', 'País', 'Estado comercial', 'Sector'][i] +
              choices(k, [['', 'Todos'], ...new Set(s.exportRows.map((d) => d[k]).filter(Boolean))], '') +
              '</label>',
          )
          .join('') +
        '</div>' +
        btn('download', 'Descargar CSV') +
        btn('start', 'Volver');
    else
      body =
        s.history
          .map(
            (h) =>
              '<section class="card"><strong>' +
              esc(h.file) +
              ' · ' +
              esc(h.project) +
              '</strong><p>' +
              esc(new Date(h.date).toLocaleString('es-ES')) +
              ' · ' +
              esc(h.user) +
              ' · ' +
              esc(h.source) +
              '</p><p>' +
              esc(h.created) +
              ' cuentas nuevas · ' +
              esc(h.linked) +
              ' vinculadas · ' +
              esc(h.updated) +
              ' actualizadas · ' +
              esc(h.contacts) +
              ' contactos nuevos · ' +
              esc(h.reused) +
              ' reutilizados · ' +
              esc(h.dup) +
              ' duplicados · ' +
              esc(h.bad) +
              ' errores · ' +
              esc(h.review) +
              ' pendientes · ' +
              esc(h.skip) +
              ' omitidas</p>' +
              (h.undone ? 'Deshecha' : btn('undo', 'Deshacer lote', h.id)) +
              '</section>',
          )
          .join('') +
        (s.history.length ? '' : 'Sin importaciones.') +
        btn('start', 'Volver');
    dlg.innerHTML =
      '<div class="heading"><h2>' +
      (s.step <= 5 ? s.step + ' / 5 · ' : '') +
      title +
      '</h2>' +
      btn('close', 'Cerrar') +
      '</div><p>' +
      esc(s.project || '') +
      '</p>' +
      body +
      '<p role="alert" class="error"></p>';
    dlg.scrollTop = 0;
  }
  const val = (k) => $('di-' + k)?.value.trim() || '';
  async function action(a, i) {
    if (a === 'close') return dlg.close();
    if (a === 'csv') return csv([], 'Plantilla');
    if (a === 'xlsx') {
      const book = new ExcelJS.Workbook(),
        sheet = book.addWorksheet('Directorio');
      sheet.columns = fields.map(([, header]) => ({ header, width: 24, style: { numFmt: '@' } }));
      const link = document.createElement('a');
      link.href = URL.createObjectURL(
        new Blob([await book.xlsx.writeBuffer()], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
      );
      link.download = 'Plantilla.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 3000);
      return;
    }
    if (a === 'start') {
      s = { step: 1, status: '', source: '' };
    }
    if (a === 'export') {
      s.exportRows = exports();
      s.step = 7;
    }
    if (a === 'download')
      return csv(
        s.exportRows.filter((d) =>
          ['project', 'country', 'Estado', 'sector'].every((k) => !val(k) || d[k] === val(k)),
        ),
        'Directorio',
        ['Estado', 'Bloqueo'],
      );
    if (a === 'read') {
      const file = $('di-file').files[0];
      if (!file || !val('project')) throw Error('Selecciona proyecto y archivo.');
      s.id = val('project');
      s.project = contactProjectName(s.id);
      s.file = file.name;
      s.source = val('source');
      s.sheets = await window.KairuReadSheets(file, true);
      s.sheet = 0;
      if (!s.sheets.length) throw Error('Libro vacío.');
      mapSheet();
      s.step = 2;
    }
    if (a === 'sheet') {
      s.sheet = Number(i);
      s.table = null;
      mapSheet();
    }
    if (a === 'prepare') {
      if (!s.table) throw Error('Elige otra hoja.');
      for (const [k] of fields) s.map[k] = Number(val(k));
      prepare();
    }
    if (a === 'back' && confirm('Volver a mapear descarta las correcciones de filas. ¿Continuar?'))
      s.step = 2;
    if (a === 'filter') {
      s.filter = i;
      s.page = 0;
    }
    if (a === 'prev') s.page--;
    if (a === 'next') s.page++;
    if (a === 'skip') {
      const item = s.items.find((x) => x.row === Number(i));
      item.skip = !item.skip;
    }
    if (a === 'edit') s.edit = plan().list.find((x) => x.row === Number(i));
    if (a === 'cancel') s.edit = null;
    if (a === 'apply') {
      const item = s.edit.item;
      for (const [k] of fields) item.d[k] = val(k);
      item.choice = val('choice');
      item.approved = s.edit.confirmable || Boolean(item.choice);
      item.skip = false;
      s.edit = null;
      s.step = 3;
    }
    if (a === 'allnames') s.items.forEach((x) => (x.split = false));
    if (a === 'review') s.step = 3;
    if (a === 'class') {
      s.step = 4;
      s.filter = 'ok';
      s.page = 0;
      s.batchId = crypto.randomUUID();
    }
    if (a === 'reject')
      return csv(
        plan()
          .list.filter((r) => r.tags.includes('skip'))
          .map((r) => ({ ...r.d, Fila: r.row, Motivo: r.msg })),
        'Pendientes',
        ['Fila', 'Motivo'],
      );
    if (a === 'save') {
      const { counts, batch } = plan();
      if (
        !batch.length ||
        !confirm(
          '¿Importar ' +
            counts.ok +
            ' filas en ' +
            s.project +
            ' como ' +
            (s.status ? 'CLIENTE ACTUAL' : 'prospecto') +
            ' para las fichas nuevas?',
        )
      )
        return;
      const result = await rpc('save', {
        p_id: s.batchId,
        p_payload: { project: s.id, file: s.file, source: s.source, status: s.status, counts, batch },
      });
      if (!s) return;
      s.history = [result];
      s.step = 5;
      await load();
    }
    if (a === 'undo') {
      if (
        !confirm(
          'Se revertirá todo el lote si sigue intacto. Las fichas nuevas irán a la papelera. ¿Continuar?',
        )
      )
        return;
      await rpc('undo', { p_id: i });
      await load();
      a = 'history';
    }
    if (a === 'history') {
      const history = await rpc('history');
      if (!s) return;
      s.history = history;
      s.step = 6;
    }
    draw();
  }
  async function run(a, i) {
    if (dlg.hasAttribute('aria-busy')) return;
    dlg.setAttribute('aria-busy', 'true');
    try {
      await action(a, i);
    } catch (e) {
      if (!s) return;
      const out = dlg.querySelector('[role=alert]');
      out.textContent = e.code === 'PGRST202' ? 'Falta instalar la consulta 46.' : e.message;
      out.scrollIntoView();
    } finally {
      dlg.removeAttribute('aria-busy');
    }
  }
  document.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('[data-action="directory-import"]')) {
      if (!directoryReady || error) return toast('Actualiza el directorio antes de importar.');
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'di-dialog';
        document.body.append(dlg);
        dlg.addEventListener('cancel', (e) => {
          if (dlg.hasAttribute('aria-busy')) e.preventDefault();
        });
        dlg.addEventListener('close', () => {
          s = null;
          dlg.replaceChildren();
        });
        dlg.addEventListener('change', (e) => {
          if (!(e.target instanceof HTMLSelectElement)) return;
          if (e.target.id === 'di-sheet') run('sheet', e.target.value);
          if (e.target.id === 'di-status') s.status = e.target.value;
        });
      }
      s = { step: 1, status: '', source: '' };
      draw();
      dlg.showModal();
    }
    const b = e.target instanceof Element && e.target.closest('[data-di]');
    if (b instanceof HTMLElement) run(b.dataset.di, b.dataset.i);
  });
})();
