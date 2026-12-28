// Revisão do mordomo: o app audita os próprios lançamentos e faz uma pergunta por vez.
// Pega: gastos em "Outros", possíveis duplicados e contas vencidas que ainda aparecem em aberto.
(function () {
  'use strict';
  const H = window.UIH; const {brl, dtc, mk} = H;
  const F = () => window.FZ || {};
  const C = () => window.MFC;
  const rows = (id) => { const s = dash.data(id); return s.status === 'ok' ? s.data || [] : []; };
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const hoje = () => iso(new Date());
  const LIMITE = 3; // perguntas por dia
  const ls = {get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }};
  const dia = () => { const x = ls.get('mf-rev-dia', {}); return x.d === hoje() ? x.n : 0; };
  const contou = () => ls.set('mf-rev-dia', {d: hoje(), n: dia() + 1});
  const resolvidos = () => new Set(ls.get('mf-rev-ok', []));
  const resolver = (k) => { const s = resolvidos(); s.add(k); ls.set('mf-rev-ok', [...s].slice(-400)); };
  const adiar = (k, dias) => { const a = ls.get('mf-rev-dep', {}); const d = new Date(); d.setDate(d.getDate() + dias); a[k] = iso(d); ls.set('mf-rev-dep', a); };
  const adiado = (k) => { const a = ls.get('mf-rev-dep', {}); return a[k] && a[k] > hoje(); };
  const semCat = (r) => !r.Categoria || /^outros$/i.test(String(r.Categoria).trim());
  const contaDe = (r) => { const m = String(r['Observação'] || '').match(/Saiu de: ([^·]+)/); return m ? m[1].trim() : ''; };

  // ---------- Perguntas ----------
  function perguntas() {
    const ok = resolvidos(); const out = [];
    const desp = rows('despesas').filter((r) => typeof r['Data para análise'] === 'string');
    const h = hoje();
    // 1) Contas vencidas que ainda aparecem em aberto (mais de 1 dia).
    const lim = new Date(); lim.setDate(lim.getDate() - 1);
    rows('pagar').filter((r) => r['Status do pagamento'] !== 'Pago' && typeof r.Vencimento === 'string' && r.Vencimento < iso(lim) && typeof r.Valor === 'number')
      .sort((a, b) => a.Vencimento.localeCompare(b.Vencimento)).slice(0, 5)
      .forEach((r) => out.push({k: 'v:' + (r.ID || r._linha), tipo: 'vencida', r}));
    // 2) Possíveis duplicados: mesmo valor com até 4 dias de diferença, nos últimos 60 dias.
    const ini = new Date(); ini.setDate(ini.getDate() - 60); const i60 = iso(ini);
    const rec = desp.filter((r) => r['Data para análise'] >= i60 && typeof r.Valor === 'number' && r.Valor >= 10).sort((a, b) => a['Data para análise'].localeCompare(b['Data para análise']));
    const vistos = new Set();
    for (let i = 0; i < rec.length; i++) for (let j = i + 1; j < rec.length; j++) {
      const a = rec[i]; const b = rec[j];
      if ((new Date(b['Data para análise']) - new Date(a['Data para análise'])) / 864e5 > 4) break;
      if (Math.abs(a.Valor - b.Valor) > 0.005 || vistos.has(a._linha) || vistos.has(b._linha)) continue;
      const kd = (r) => [r.ID || '', r['Data para análise'], r.Valor].join('~');
      const k = 'd:' + [kd(a), kd(b)].sort().join('|');
      if (ok.has(k)) continue;
      vistos.add(a._linha); vistos.add(b._linha); out.push({k, tipo: 'dup', a, b});
    }
    // 3) Gastos em "Outros", agrupados por quem recebeu ou pela descrição (uma resposta resolve o grupo).
    const grupos = {};
    desp.filter(semCat).forEach((r) => {
      const nome = C().paraDe(r) || String(r['Descrição'] || '').trim() || 'Sem descrição';
      const g = C().norm(nome); if (!grupos[g]) grupos[g] = {nome, lst: [], tot: 0, porPara: !!C().paraDe(r)};
      grupos[g].lst.push(r); grupos[g].tot += typeof r.Valor === 'number' ? r.Valor : 0;
    });
    Object.entries(grupos).sort((x, y) => y[1].tot - x[1].tot).forEach(([g, o]) => out.push({k: 'o:' + g, tipo: 'outros', ...o}));
    return out.filter((q) => !ok.has(q.k) && !adiado(q.k));
  }

  // Quanto do mês atual já está classificado.
  function progresso() {
    const m = hoje().slice(0, 7);
    const lst = rows('despesas').filter((r) => typeof r['Data para análise'] === 'string' && r['Data para análise'].slice(0, 7) === m);
    if (!lst.length) return null;
    const tot = lst.reduce((a, r) => a + (typeof r.Valor === 'number' ? r.Valor : 0), 0);
    const bons = lst.filter((r) => !semCat(r)).reduce((a, r) => a + (typeof r.Valor === 'number' ? r.Valor : 0), 0);
    return tot > 0 ? Math.round(bons / tot * 100) : 100;
  }

  // ---------- Tela ----------
  let ocupado = false;
  const feito = async (q, msg, marca) => { if (marca) resolver(q.k); contou(); F().aviso(msg || 'Feito'); await F().recarregar(); };
  const botao = (txt, cls, fn) => { const b = mk('button', 'fz-btn ' + (cls || ''), txt); b.type = 'button'; b.onclick = async () => { if (ocupado) return; ocupado = true; b.disabled = true; try { await fn(); } catch (e) { F().aviso('Não deu certo: ' + e.message, true); } finally { ocupado = false; b.disabled = false; } }; return b; };

  function corpo(q) {
    if (q.tipo === 'vencida') {
      const r = q.r;
      return [mk('p', 'fz-rev-q', 'A conta "' + r.Credor + '" de ' + brl(r.Valor) + ' venceu em ' + dtc(r.Vencimento) + ' e ainda aparece em aberto. Você já pagou?'),
        acoes(botao('Já paguei', '', async () => { contou(); F().pagarConta(r); }), botao('Ainda não', 'fz-btn-sec', async () => { adiar(q.k, 3); contou(); desenhar(null, true); }))];
    }
    if (q.tipo === 'dup') {
      const li = (r) => { const d = mk('div', 'fz-rev-it'); d.append(mk('b', null, r['Descrição'] || 'Sem descrição'), mk('span', null, dtc(r['Data para análise']) + ' · ' + (r.Categoria || 'Outros') + (r['Forma de pagamento'] ? ' · ' + r['Forma de pagamento'] : ''))); return d; };
      // Apaga o que tem menos informação (sem comprovante, em "Outros"); devolve o valor ao saldo se tinha mexido.
      const peso = (r) => (/drive|https?:/i.test(String(r['Observação'] || '')) ? 2 : 0) + (semCat(r) ? 0 : 1);
      const sai = peso(q.a) < peso(q.b) ? q.a : q.b;
      return [mk('p', 'fz-rev-q', 'Dois gastos de ' + brl(q.a.Valor) + ' em dias próximos. São o mesmo gasto?'), li(q.a), li(q.b),
        acoes(botao('Sim, apagar um', '', async () => {
          await G.apagar('despesas', sai._linha);
          const c = contaDe(sai); if (c) await F().ajustarSaldo(c, sai.Valor, sai['Data para análise']);
          await feito(q, 'Apaguei "' + (sai['Descrição'] || 'o repetido') + '"', true);
        }), botao('Não, são dois', 'fz-btn-sec', async () => { await feito(q, 'Certo, os dois ficam', true); }))];
    }
    // Outros
    const n = q.lst.length;
    const txt = n > 1 ? n + ' gastos ' + (q.porPara ? 'para ' + q.nome : '"' + q.nome + '"') + ' (' + brl(q.tot) + ') estão em Outros. O que foram?'
      : (q.porPara ? 'Pagamento de ' + brl(q.tot) + ' para ' + q.nome : '"' + q.nome + '" (' + brl(q.tot) + ')') + ' em ' + dtc(q.lst[0]['Data para análise']) + ' está em Outros. O que foi?';
    const inp = mk('input', 'fz-in'); inp.type = 'text'; const banco = /\b(pix|ted|doc|transf|pagamento|pagto|compra|d[eé]bito|boleto|saque|tarifa)\b|\d{3,}/i.test(q.nome);
    inp.placeholder = banco ? 'Opcional: descreva melhor' : 'Ex.: bolo de pote';
    const sel = mk('select', 'fz-in'); const ops = F().cats().filter((c) => c !== 'Outros').concat(['Outros']);
    const o0 = mk('option', null, 'Escolha a categoria'); o0.value = ''; sel.appendChild(o0);
    ops.forEach((c) => { const o = mk('option', null, c); o.value = c; sel.appendChild(o); });
    const oN = mk('option', null, '+ Criar categoria'); oN.value = '__nova'; sel.appendChild(oN);
    const nova = mk('input', 'fz-in'); nova.type = 'text'; nova.placeholder = 'Nome da nova categoria'; nova.hidden = true;
    const dica = mk('span', 'fz-f-d fz-sug');
    let mexeu = false; let sub = '';
    const sug = (t) => { const s = C().sugerir(t, q.nome) || C().porPalavras(q.nome); if (s && !mexeu && ops.includes(s.cat) && s.cat !== 'Outros') { sel.value = s.cat; sub = s.sub || ''; dica.textContent = 'Sugestão: ' + s.cat + (s.sub ? ' · ' + s.sub : ''); } else if (!mexeu) { sub = ''; sel.value = ''; dica.textContent = 'Escolha a categoria. Da próxima vez o app já sabe.'; } };
    sel.addEventListener('change', () => { mexeu = true; sub = ''; dica.textContent = ''; nova.hidden = sel.value !== '__nova'; if (!nova.hidden) nova.focus(); });
    inp.addEventListener('input', () => sug(inp.value));
    sug('');
    const lab1 = mk('label', 'fz-f'); lab1.append(mk('span', 'fz-f-l', 'O que foi?'), inp, dica);
    const lab2 = mk('label', 'fz-f'); lab2.append(mk('span', 'fz-f-l', 'Categoria'), sel, nova);
    const salvar = botao(n > 1 ? 'Salvar nos ' + n : 'Salvar', '', async () => {
      const d = inp.value.trim(); const cat = sel.value === '__nova' ? nova.value.trim() : sel.value;
      if (!cat) { dica.textContent = 'Escolha a categoria antes de salvar.'; sel.focus(); return; }
      const tipo = (F().TIPO || {})[cat] || 'Discricionária';
      await G.alterarVarios('despesas', q.lst.map((r) => {
        const o = {Categoria: cat, Tipo: tipo};
        if (sub && !r.Subcategoria) o.Subcategoria = sub;
        // A descrição era o nome de quem recebeu: troca pelo que foi e guarda o nome na observação (para o app aprender).
        // Extrato ("PIX ENVIADO - FULANO"): guarda o nome para o app aprender.
        const pb = C().paraDoBanco(r['Descrição']);
        if (pb && !/Pago para:/.test(String(r['Observação'] || ''))) o['Observação'] = [String(r['Observação'] || '').trim(), 'Pago para: ' + pb].filter(Boolean).join(' · ');
        if (d && (q.porPara || C().norm(r['Descrição']) === C().norm(q.nome) || !r['Descrição'])) {
          o['Descrição'] = F().texto(d);
          if (!C().paraDe(r) && r['Descrição'] && !q.porPara && !/\b(pix|ted|doc|transf|pagamento|pagto|compra|d[eé]bito|boleto|saque|tarifa)\b/i.test(r['Descrição'])) o['Observação'] = [r['Observação'], 'Pago para: ' + r['Descrição']].filter(Boolean).join(' · ');
        }
        return [r._linha, o];
      }));
      await feito(q, n > 1 ? n + ' gastos classificados' : 'Classificado', cat === 'Outros');
    });
    return [mk('p', 'fz-rev-q', txt), lab1, lab2, acoes(salvar, botao('Depois', 'fz-btn-sec', async () => { adiar(q.k, 1); contou(); desenhar(null, true); }))];
  }
  const acoes = (...bs) => { const d = mk('div', 'fz-rev-acts'); d.append(...bs); return d; };

  let el = null;
  function desenhar(alvo, forca) {
    if (alvo) el = alvo; if (!el) return;
    if (['despesas', 'pagar'].some((id) => dash.data(id).status !== 'ok')) return;
    // Não redesenha no meio de uma resposta (a pessoa pode estar digitando).
    if (!forca && el.contains(document.activeElement)) return;
    const qs = perguntas();
    // Mesma pergunta já na tela: não refaz (o teclado do celular fecha e a tela redesenha; isso apagava o que a pessoa escreveu).
    if (!forca && !el.hidden && qs[0] && el.dataset.k === qs[0].k) return;
    el.dataset.k = ''; const p = progresso(); const feitas = dia();
    const livre = ls.get('mf-rev-livre', '') === hoje();
    if (!qs.length || (feitas >= LIMITE && !livre)) {
      if (qs.length) { const mais = botao('Continuar agora', 'fz-btn-sec', async () => { ls.set('mf-rev-livre', hoje()); desenhar(null, true); }); el.hidden = false; el.replaceChildren(topo(p), mk('p', 'fz-hint', 'Revisão de hoje feita. Faltam ' + qs.length + ': amanhã eu mostro mais.'), acoes(mais)); return; }
      el.hidden = true; return;
    }
    el.hidden = false;
    const q = qs[0];
    const rod = mk('div', 'fz-rev-rod', (qs.length > 1 ? 'Faltam ' + qs.length + ' para revisar' : 'Última para revisar') + (livre ? '' : ' · hoje ' + (feitas + 1) + ' de ' + LIMITE));
    el.replaceChildren(topo(p), ...corpo(q), rod); el.dataset.k = q.k;
  }
  function topo(p) {
    const t = mk('div', 'fz-sec-top'); t.appendChild(mk('h2', null, 'Revisão do mordomo'));
    const box = mk('div', 'fz-rev-top'); box.appendChild(t);
    if (p != null) {
      const b = mk('div', 'fz-rev-bar'); const f = mk('div', 'fz-rev-fill'); f.style.width = p + '%'; b.appendChild(f);
      box.append(mk('span', 'fz-rev-pct', 'Seu mês está ' + p + '% classificado'), b);
    }
    return box;
  }
  dash.draw('ini_rev', desenhar);
  window.MF_REV = {perguntas, progresso};
})();
