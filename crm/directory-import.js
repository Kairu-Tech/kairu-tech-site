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
  const rpc = (action, args = {}, extended=false) =>
    crmConnection.request(extended?'rpc/kt_directory_import54':'rpc/kt_directory_import', {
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
    s.conflicts=new Set();
    s.fillBlank=false;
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
    s.filter = 'ok';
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
    const index=(items,by)=>{
      const map=new Map();
      for(const row of items){
        const id=by(row);
        if(!map.has(id))map.set(id,[]);
        map.get(id).push(row);
      }
      return map;
    };
    const accounts=index(dir.accounts,x=>key(x.data.name));
    const linksByAccount=index(dir.links.filter(l=>l.active!==false),x=>x.accountId);
    const clients=rows.filter(x=>x.data.kind==='client');
    const clientsByName=index(clients,x=>key(x.data.name));
    const projectRows=clients.filter(x=>x.data.project===s.project);
    const byId=new Map(projectRows.map(x=>[x.data.id,x]));
    const linkedRows=index(projectRows,x=>x.data.directoryAccountId);
    const byEmail=index(dir.contacts,x=>normalizeContactEmail(x.data.email));
    const byAccount=index(dir.contacts,x=>x.account_id);
    const blockedIds=new Set(people),oldEmails=new Set(legacy.map(c=>normalizeContactEmail(c.email)));
    const emailGroups=index(s.items.filter(x=>!x.skip&&x.d.email),x=>normalizeContactEmail(x.d.email));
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
      if(s.conflicts?.has(row))return stop('review','Coincidencia detectada al comprobar la base. Revisa la cuenta antes de reintentar.');
      if(d.email && emailGroups.get(d.email)?.some(other=>key(other.d.name)!==key(d.name))){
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
      const matches = (r.options = accounts.get(key(d.name)) || []);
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
      const links=a?(linksByAccount.get(a.id)||[]):[];
      const records=a?[...new Set([...(linkedRows.get(a.id)||[]),...links.map(l=>byId.get(l.recordId)).filter(Boolean)])]:[];
      if(records.length>1||clientsByName.get(key(d.name))?.some(x=>!a||(x.data.project===s.project&&!records.includes(x))))
        return stop('review','Ficha sin vínculo inequívoco');
      const old = records[0],
        id = a?.id || key(d.name);
      r.id = id;
      tags.push(a ? 'old' : 'fresh');
      if (a && !old) tags.push('link');
      const candidates=!has?[]:d.email?(byEmail.get(d.email)||[]):(byAccount.get(a?.id)||[]).filter(c=>
        [phone(c.data.phone),phone(c.data.mobile)].some(n=>n&&[d.phone,d.mobile].includes(n)));
      const c = candidates[0];
      if (c) {
        tags.push('known');
        if (candidates.length > 1 || c.account_id !== a?.id || blocked(c.data) || blockedIds.has(c.id)) {
          tags.push('dup');
          return stop('review', 'Contacto bloqueado, ambiguo o de otra cuenta');
        }
        if (
          !d.email &&
          norm(c.data.name || [c.data.firstName, c.data.lastName].join(' ')) !==
            norm([d.firstName, d.lastName].join(' '))
        )
          return stop('review', 'Teléfono compartido');
        const changed=personKeys.filter(k=>k!=='email'&&d[k]&&c.data[k]&&norm(c.data[k])!==norm(d[k]));
        if(changed.length){
          const detail=changed.map(k=>fields.find(f=>f[0]===k)[1]+': '+c.data[k]+' → '+d[k]).join(' · ');
          const alreadyLinked=old&&links.some(l=>l.recordId===old.data.id&&l.contactId===c.id);
          if(!item.approved||alreadyLinked){
            r.confirmable=!alreadyLinked;
            return stop('review','Datos diferentes. Se conserva el contacto actual. '+detail);
          }
        }
        if (old && links.some((l) => l.recordId === old.data.id && l.contactId === c.id))
          return stop('dup', 'Contacto ya vinculado');
      } else if (d.email && oldEmails.has(d.email))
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
        accountKeys.some(
          (k) =>
            (!old||['website','country','region','province','municipality','address','sector'].includes(k)) &&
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
      r.group=g;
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
    const {list,counts}=plan();
    const labels={ok:'Listas para importar', pending:'Pendientes de revisión', excluded:'Duplicadas u omitidas'};
    for(const r of list){
      if(r.tags.includes('ok')) continue;
      r.tags.push(r.tags.some(k=>['review','bad','missing'].includes(k))?'pending':'excluded');
    }
    const filtered=list.filter(r=>r.tags.includes(s.filter));
    s.page=Math.min(s.page,Math.max(0,Math.ceil(filtered.length/20)-1));
    const controls=
      (s.step === 3
        ? '<p>' + btn('back', 'Mapeo') + (counts.ok ? btn('class', 'Comprobar las '+counts.ok+' válidas') : '') + '</p>'
        : '<label>Solo para fichas nuevas ' +
          choices(
            'status',
            [
              ['', 'Prospección · sin estado de cliente'],
              ['Actual', 'Cliente actual · sin licencias'],
            ],
            s.status,
          ) +
          '</label>'+
          (s.extended?'<label style="display:flex;align-items:center;gap:8px"><input style="width:18px;height:18px;min-height:18px" id="di-fill" type="checkbox" '+(s.fillBlank?'checked':'')+'>Completar campos vacíos de cuentas al añadir contactos</label><p>Solo web, país, región, provincia, municipio, dirección y sector de la ficha del proyecto. No se modifican contactos existentes.</p>':'<p>Modo compatible con la consulta 46. Para completar campos vacíos y comprobar coincidencias en el servidor se necesita el complemento 54.</p>')+
          '<p>Sin oportunidades ni envíos. Se omiten ' +
          counts.skip +
          ' filas.</p>' +
          btn('review', 'Volver') +
          (counts.ok ? btn('save', 'Importar todas las válidas sin duplicar (' + counts.ok + ')') : ''));
    const cards=Object.entries(labels).map(([k,label],i)=>
      '<button type="button" data-di="filter" data-i="'+k+'" aria-pressed="'+(s.filter===k)+
      '" style="text-align:left;padding:14px;background:'+['#e1f5ee','#fff2da','#edf2f6'][i]+
      ';color:#123345;border:2px solid '+(s.filter===k?'#10635e':'transparent')+'"><strong style="display:block;font-size:24px">'+
      list.filter(r=>r.tags.includes(k)).length+'</strong>'+label+'</button>').join('');
    return (
      '<div class="fields">'+cards+'</div><p>Se importan todas las filas válidas del archivo, aunque cambies de filtro. Las demás quedan fuera.</p>'+
      controls+'<details><summary>Más filtros · '+list.length+' filas (las categorías pueden coincidir)</summary>'+
      Object.entries(groups).map(([k,t])=>btn('filter',t+' · '+counts[k],k)).join('')+'</details>'+
      '<h3>'+(labels[s.filter]||groups[s.filter])+' · '+filtered.length+' filas</h3>'+
      btn('issues','Descargar incidencias en Excel')+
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
      (filtered.length > (s.page + 1) * 20 ? btn('next', 'Más filas') : '')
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
        '</h3><p>'+esc(s.edit.msg)+'</p><div class="fields">' +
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
        (s.step===5?'<h3>Importación completada · '+s.history.length+' bloques</h3><p>Las incidencias del archivo se indican en el primer bloque.</p>':'')+s.history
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
  // Keep each account together so its version and links are checked once.
  function makeJob(batch,counts,list){
    const sizes=new Map();
    for(const r of list)if(r.group)sizes.set(r.group,(sizes.get(r.group)||0)+1);
    const parts=[];
    for(const group of batch){
      const size=sizes.get(group);
      let part=parts.at(-1);
      if(!part||part.size+size>25){
        part={id:crypto.randomUUID(),size:0,batch:[]};
        parts.push(part);
      }
      part.batch.push(group);
      part.size+=size;
    }
    parts.forEach((part,i)=>{
      const suffix=parts.length>1?' · '+(i+1)+'/'+parts.length:'';
      // File-level omissions are reported only on the first receipt.
      part.payload={project:s.id,file:s.file.slice(0,300-suffix.length)+suffix,
        source:s.source,status:s.status,batch:part.batch,
        counts:i?{dup:0,bad:0,missing:0,review:0,skip:0}:counts,
        ...(s.extended?{fillBlank:Boolean(s.fillBlank)}:{})};
    });
    return {parts,extended:s.extended,total:counts.ok,done:0,receipts:[]};
  }
  function showProgress(job,message=''){
    const n=job.receipts.length;
    dlg.innerHTML='<h2>Importar contactos · '+esc(s.project)+'</h2>'+
      '<progress style="width:100%;accent-color:#12655d" max="'+job.total+'" value="'+job.done+'"></progress>'+
      '<p role="status">'+job.done+' de '+job.total+' filas confirmadas · '+
      (n===job.parts.length?'Actualizando el directorio':'Bloque '+(n+1)+' de '+job.parts.length)+'</p>'+
      '<p>La reanudación solo está disponible en esta ventana. Cada bloque tiene su propio registro en el historial.</p>'+
      '<p role="alert">'+esc(message)+'</p>'+
      (message?btn('resume',n===job.parts.length?'Actualizar sin volver a importar':'Reanudar importación')+btn('close','Cerrar'):'');
    dlg.scrollTop=0;
  }
  async function processJob(){
    const current=s, job=s.job;
    try{
      while(job.receipts.length<job.parts.length){
        showProgress(job);
        const part=job.parts[job.receipts.length];
        const receipt=await rpc('save',{p_id:part.id,p_payload:part.payload},job.extended);
        if(s!==current)return;
        if(receipt?.id!==part.id)throw Error('No se ha podido confirmar el bloque.');
        job.receipts.push(receipt);
        job.done+=part.size;
      }
      showProgress(job);
      await load();
      if(s!==current)return;
      if(!directoryReady||error)throw Error('Directorio pendiente de actualizar.');
      s.history=job.receipts.slice().reverse();
      s.step=5;
      s.job=null;
      draw();
    }catch(e){
      if(s!==current) return;
      const saved=job.receipts.length===job.parts.length;
      showProgress(job,saved?'Todo guardado. Falta actualizar el directorio.':
        (e.code==='57014'?'Consulta cancelada (57014).':e.message)+
        ' El bloque actual no está confirmado. Al reanudar se conserva su identificador. Si persiste, revisa el historial antes de volver a cargar el archivo.');
    }
  }
  function allowClose(){
    return !s?.job||confirm('Al cerrar perderás la reanudación. Los bloques guardados se conservan. Actualiza el CRM y revisa el historial antes de volver a importar. ¿Cerrar?');
  }
  async function action(a, i) {
    if (a === 'close') return allowClose() && dlg.close();
    if (a === 'csv') return csv([], 'Plantilla');
    if (a === 'xlsx'||a==='issues') {
      const book = new ExcelJS.Workbook(),
        sheet = book.addWorksheet('Directorio');
      sheet.columns = fields.map(([, header]) => ({ header, width: 24, style: { numFmt: '@' } }));
      if(a==='issues'){
        sheet.name='Incidencias';
        sheet.columns=[{header:'Fila',width:10},{header:'Motivo',width:64},...fields.map(([,header])=>({header,width:24,style:{numFmt:'@'}}))];
        for(const r of plan().list.filter(r=>r.tags.includes('skip')))
          sheet.addRow([r.row,r.msg,...fields.map(([k])=>String(r.d[k]||''))]);
        sheet.views=[{state:'frozen',ySplit:1}];
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(
        new Blob([await book.xlsx.writeBuffer()], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
      );
      link.download = a==='issues'?'Incidencias.xlsx':'Plantilla.xlsx';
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
      s.conflicts?.delete(item.row);
      item.choice = val('choice');
      item.approved = s.edit.confirmable || Boolean(item.choice);
      item.skip = false;
      s.edit = null;
      s.step = 3;
    }
    if (a === 'allnames') s.items.forEach((x) => (x.split = false));
    if (a === 'review') s.step = 3;
    if (a === 'class') {
      const current=s;
      const {list,batch}=plan();
      if(!batch.length)throw Error('No hay filas válidas. Revisa las incidencias.');
      const blockedGroups=new Set();
      s.extended=true;
      for(let n=0;n<batch.length;n+=25){
        const part=batch.slice(n,n+25);
        dlg.querySelector('[role=alert]').textContent='Comprobando cuentas '+(n+1)+'–'+Math.min(n+25,batch.length)+' de '+batch.length;
        const result=await rpc('check',{p_payload:{project:s.id,batch:part.map(({account,aid,rid})=>({account:{name:account.name},aid,rid}))}},true)
          .catch(e=>{if(!n && ['PGRST202','42883'].includes(e.code))return 'legacy';throw e;});
        if(current!==s)return;
        if(result==='legacy'&&!n){s.extended=false;break;}
        if(!Array.isArray(result?.conflicts))throw Error('No se pudieron comprobar las cuentas.');
        for(const i of result.conflicts){
          if(!part[i])throw Error('Resultado de coincidencias inesperado.');
          blockedGroups.add(part[i]);
        }
      }
      if(blockedGroups.size){
        for(const r of list)if(blockedGroups.has(r.group))s.conflicts.add(r.row);
        s.filter='review';s.page=0;draw();
        dlg.querySelector('[role=alert]').textContent='Se han separado las cuentas en conflicto. Revisa las incidencias o continúa con las filas válidas.';
        dlg.querySelector('[role=alert]').scrollIntoView();
        return;
      }
      s.step = 4;
      s.filter = 'ok';
      s.page = 0;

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
      const { counts, batch, list } = plan();
      if(!directoryReady||error)throw Error('Actualiza el directorio antes de guardar.');
      if (
        !batch.length ||
        !confirm(
          'Cada bloque se guarda y se deshace por separado. ¿Importar ' +
            counts.ok +
            ' filas en ' +
            s.project +
            ' como ' +
            (s.status ? 'CLIENTE ACTUAL' : 'prospecto') +
            ' para las fichas nuevas?'+(s.extended&&s.fillBlank?' Se completarán los campos descriptivos vacíos de las cuentas existentes.':''),
        )
      )
        return;
      s.job=makeJob(batch,counts,list);
    }
    if(a==='save'||a==='resume')return processJob();
    if (a === 'undo') {
      if (
        !confirm(
          'Se revertirá todo el lote si sigue intacto. Las fichas nuevas irán a la papelera. ¿Continuar?',
        )
      )
        return;
      await rpc('undo', { p_id: i },Boolean(s.history.find(h=>h.id===i)?.mixed54));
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
      if(a==='save'&&/Ya existe la cuenta|La cuenta ya tiene ficha|Ficha modificada|Cuenta bloqueada o modificada/.test(e.message)){
        await load();
        if(!s)return;
        s.step=3;s.filter='all';s.page=0;
        for(const x of s.items){x.approved=false;x.choice='';}
        draw();
      }
      const out = dlg.querySelector('[role=alert]');
      out.textContent = a==='class' && e.code==='57014' ? 'Comprobación cancelada (57014). Todavía no se ha guardado ninguna fila en este paso.' : e.code === 'PGRST202'
        ? (s.extended||s.history?.some(h=>h.mixed54&&h.id===i)?'Revisa el complemento 54.':'Falta instalar la consulta 46.')
        : e.message;
      out.scrollIntoView();
    } finally {
      dlg.removeAttribute('aria-busy');
    }
  }
  document.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('[data-action="directory-import"]')) {
      if(dlg?.open)return;
      if (!directoryReady || error) return toast('Actualiza el directorio antes de importar.');
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'di-dialog';
        document.body.append(dlg);
        dlg.addEventListener('cancel', (e) => {
          if (dlg.hasAttribute('aria-busy')||!allowClose()) e.preventDefault();
        });
        dlg.addEventListener('close', () => {
          s = null;
          dlg.replaceChildren();
        });
        dlg.addEventListener('change', (e) => {
          if(!s||dlg.hasAttribute('aria-busy'))return;
          if(e.target.id==='di-fill')s.fillBlank=e.target.checked;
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
