// Importar: foto ou PDF de comprovante, cupom fiscal (NFC-e), extrato (PDF, OFX, CSV) e conversa exportada do WhatsApp (.zip).
// Tudo é lido no próprio aparelho; só o resultado vai para a planilha da pessoa.
(function () {
  const F = window.FZ; const MF = window.MF;
  const LIBS = Object.assign({
    pdf: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/build/pdf.min.mjs',
    pdfWorker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/build/pdf.worker.min.mjs',
    zip: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
    ocr: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
    qr: 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js',
  }, window.MF_LIBS || {});
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const brl = (v) => (typeof v === 'number' ? v.toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'}) : '—');
  const dtc = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '');
  const pad = (n) => String(n).padStart(2, '0');
  const isoHoje = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

  // ---------- Carregar bibliotecas só quando precisar ----------
  const script = (src, global) => new Promise((ok, falha) => {
    if (window[global]) { ok(window[global]); return; }
    const s = document.createElement('script'); s.src = src; s.onload = () => ok(window[global]); s.onerror = () => falha(new Error('Sem internet para carregar o leitor.'));
    document.head.appendChild(s);
  });
  let pdfP = null;
  const pdfjs = () => pdfP || (pdfP = import(new URL(LIBS.pdf, location.href).href).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL(LIBS.pdfWorker, location.href).href; return m; }).catch(() => { pdfP = null; throw new Error('Não consegui carregar o leitor de PDF.'); }));
  const jszip = () => script(LIBS.zip, 'JSZip');
  let workerP = null;
  const ocrWorker = () => workerP || (workerP = script(LIBS.ocr, 'Tesseract').then((T) => T.createWorker('por')).catch((e) => { workerP = null; throw e; }));

  // ---------- Ler um arquivo qualquer ----------
  const ehPDF = (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
  const ehZIP = (b) => b[0] === 0x50 && b[1] === 0x4B;
  const ehImg = (b) => (b[0] === 0xFF && b[1] === 0xD8) || (b[0] === 0x89 && b[1] === 0x50) || (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57);
  function reduzir(blob, max) {
    return new Promise((ok, falha) => {
      const img = new Image(); const url = URL.createObjectURL(blob);
      img.onload = () => {
        const esc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? ok({blob: b, canvas: c}) : falha(new Error('Não consegui abrir a foto.'))), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não consegui abrir a imagem.')); };
      img.src = url;
    });
  }
  async function ocrCanvas(canvas) {
    const w = await ocrWorker();
    const r = await w.recognize(canvas);
    return (r && r.data && r.data.text) || '';
  }
  // Devolve {tipo, texto, linhas, blob, ext}
  async function lerDocumento(bytes) {
    if (ehPDF(bytes)) {
      const lib = await pdfjs();
      const ls = await MF.linhasDePDF(lib, bytes.slice(0));
      let texto = MF.textoDeLinhas(ls);
      const blob = new Blob([bytes], {type: 'application/pdf'});
      if (texto.replace(/\s/g, '').length < 20) {
        // PDF escaneado (só imagem): desenha a 1ª página e lê como foto.
        const doc = await lib.getDocument({data: bytes.slice(0)}).promise; const pg = await doc.getPage(1);
        const vp = pg.getViewport({scale: 2}); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await pg.render({canvasContext: c.getContext('2d'), viewport: vp}).promise;
        texto = await ocrCanvas(c);
        return {tipo: MF.classificar(texto), texto, linhas: null, blob, ext: '.pdf'};
      }
      return {tipo: MF.classificar(texto), texto, linhas: ls, blob, ext: '.pdf'};
    }
    if (ehImg(bytes)) {
      const {blob, canvas} = await reduzir(new Blob([bytes]), 1600);
      const texto = await ocrCanvas(canvas);
      return {tipo: MF.classificar(texto), texto, linhas: null, blob, ext: '.jpg'};
    }
    return {tipo: 'outro', texto: '', linhas: null};
  }

  // ---------- Categorias ----------
  const chute = (desc) => {
    const C = window.MFC; const m = C && (C.porRecebedor(desc) || C.porHistorico(desc) || C.porPalavras(desc));
    if (m && F.CATS.includes(m.cat)) return m.cat;
    const d = String(desc || '').toLowerCase();
    if (/mercado|supermerc|atacad|assa[ií]|mateus|\bmat\b|carrefour|padaria|a[cç]ougue|carnes|hortifruti|ifood|lanche|restaurante|pizz/.test(d)) return 'Alimentação';
    if (/uber|99 tecnologia|\b99\b|posto|petrol|combust|[oô]nibus|estacion/.test(d)) return 'Transporte';
    if (/farm[aá]cia|drogaria|pague menos|extrafarma|cl[ií]nica|hospital|laborat/.test(d)) return 'Saúde';
    if (/energia|equatorial|[aá]gua|caema|internet|claro|vivo|tim\b|oi\b/.test(d)) return 'Contas da casa';
    if (/aluguel|condom/.test(d)) return 'Moradia';
    if (/igreja|adventista|associa[cç][aã]o maranhense|d[ií]zimo|oferta/.test(d)) return 'Dízimo e ofertas';
    if (/escola|faculdade|curso|anhanguera/.test(d)) return 'Educação';
    if (/netflix|spotify|youtube|prime|assinatura/.test(d)) return 'Assinaturas';
    if (/fatura|cart[aã]o|empr[eé]stimo|parcela/.test(d)) return 'Dívidas e parcelas';
    if (/das |simples|imposto|iptu|ipva|detran|receita federal/.test(d)) return 'Impostos e taxas';
    return 'Outros';
  };
  const selCat = (val) => { const s = mk('select', 'fz-in fz-ext-s'); F.CATS.forEach((c) => { const o = mk('option', null, c); o.value = c; s.appendChild(o); }); s.value = val; s.onclick = (e) => e.stopPropagation(); return s; };

  // ---------- Duplicados ----------
  // Mesmo valor com até 4 dias de diferença: o banco lança Pix de feriado e fim de semana no próximo dia útil.
  const perto = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string') return false; return Math.abs(new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) <= 4 * 864e5; };
  const jaGasto = (data, valor) => F.rows('despesas').some((r) => perto(r.Data, data) && Math.abs((r.Valor || 0) - valor) < 0.005);
  const jaEntrada = (data, valor) => F.rows('receitas').some((r) => perto(r['Data do recebimento'], data) && Math.abs((r['Valor líquido recebido'] || 0) - valor) < 0.005);

  // ---------- Itens do cupom -> aba COMPRAS ----------
  const grupoItem = (d) => {
    d = d.toUpperCase();
    if (/^F |^V |BANANA|TOMATE|CEBOLA|BATAT|CENOURA|LIMAO|ALFACE|CHEIRO|PIMENT|FRUTA|LARANJA|MACA|MAMAO/.test(d)) return 'Hortifruti';
    if (/LEITE|IOG|QUEIJO|MANTEIG|REQUEIJ|MARGAR/.test(d)) return 'Laticínios';
    if (/CARNE|FGO|FRANGO|PEITO|COXA|LINGUI|SALSICH|OVO|PEIXE|SARDINHA|BOVIN|SUIN|MOIDA/.test(d)) return 'Carnes e proteínas';
    if (/REFRI|SUCO|POLPA|AGUA|CAFE|CHA |COCA|GUARANA/.test(d)) return 'Bebidas';
    if (/BISC|BOLACH|CHOC|SALG|DOCE|BALA|GOMA|PIPOCA|TEKITO|WAFER/.test(d)) return 'Lanches e guloseimas';
    if (/SABAO|DETERG|AMACI|DESINF|SANIT|ALVEJ|ESPONJ|LIMP|AGUA SANIT|Q BOA|VEJA|BOM AR|INSETIC|SACO LIXO|SACO P LIXO|PANO|VASSOUR|RODO/.test(d)) return 'Produtos de limpeza';
    if (/SABONET|SHAMPOO|CONDIC|CREME DENT|CR DENT|ESCOVA|DESOD|PAPEL HIG|P HIG|ABSORV|FRALDA|COTONETE|HASTE|LAMINA|APARELHO BARB|ENXAG|FIO DENT|HIDRAT|PROTETOR/.test(d)) return 'Higiene pessoal';
    if (/COLA |TINTA|LAPIS|CADERNO|CANETA|BORRACHA/.test(d)) return 'Material escolar';
    if (/ARROZ|FEIJ|ACUC|SAL |OLEO|MAC |MACARR|FARIN|FLOC|AVEIA|CUSCUZ|TORRADA|PAO/.test(d)) return 'Alimentos básicos';
    return 'Outros';
  };
  // O app aprende: se a família já mudou o grupo de um produto, usa o mesmo grupo nas próximas compras.
  // Guarda o que veio escrito no cupom e o nome/grupo que a família deu: na próxima compra, o mesmo texto já entra com o nome e o grupo certos.
  const semEsp = (x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const aprendido = (desc) => {
    const k = semEsp(desc);
    const r = F.rows('alimentacao').slice().reverse().find((x) => semEsp(x['Descrição no cupom'] || x['Produto padronizado']) === k && ((x.Categoria && x.Categoria !== 'Outros') || (x['Descrição no cupom'] && semEsp(x['Produto padronizado']) !== k)));
    return r ? {nome: r['Produto padronizado'] || desc, grupo: r.Categoria && r.Categoria !== 'Outros' ? r.Categoria : grupoItem(desc)} : {nome: desc, grupo: grupoItem(desc)};
  };
  F._aprendido = (d) => aprendido(d);
  F._cc = (c) => revisarContracheque(c);
  const itensParaCompras = (c) => (c.itens || []).map((i) => { const a = aprendido(i.desc); return {
    Data: F.paraPlanilha(c.data || isoHoje()), Estabelecimento: F.texto(c.loja || ''), 'Produto padronizado': F.texto(i.naoLido ? 'Itens não lidos' : a.nome), 'Descrição no cupom': F.texto(i.desc), Marca: '', Categoria: i.naoLido ? 'Outros' : a.grupo,
    'Quantidade comprada': i.qtd, 'Unidade de medida': i.un, 'Preço total': i.vtotal, 'Preço por kg / L / un': i.qtd > 0 ? Math.round(i.vtotal / i.qtd * 100) / 100 : '',
  }; });

  // ---------- Tela de progresso ----------
  function progresso(titulo) {
    const st = mk('p', 'fz-hint', 'Preparando…'); const barra = mk('div', 'fz-prog'); const fill = mk('div', 'fz-prog-f'); barra.appendChild(fill);
    F.abrirModal(titulo, [st, barra, mk('p', 'fz-f-d', 'A leitura é feita no seu aparelho. Na primeira vez demora um pouco mais.')]);
    return {txt: (t) => { st.textContent = t; }, pct: (p) => { fill.style.width = Math.max(3, Math.round(p * 100)) + '%'; }};
  }

  // ---------- Um arquivo: comprovante, cupom ou extrato ----------
  async function arquivoUnico(bytes, nome) {
    const pr = progresso('Lendo ' + (nome || 'o arquivo'));
    try {
      pr.txt('Lendo…'); pr.pct(0.3);
      const d = await lerDocumento(bytes);
      if (d.tipo === 'extrato' && d.linhas) { const movs = MF.extratoPDF(d.linhas); if (movs.length) { revisarExtrato(movs, nome || 'extrato.pdf', MF.saldoFinal(MF.textoDeLinhas(d.linhas)), MF.textoDeLinhas(d.linhas)); return; } }
      if (d.tipo === 'nfce') { revisarCupom(MF.lerNFCe(d.linhas, d.linhas ? null : d.texto), d); return; }
      if (d.tipo === 'contracheque') { const c = MF.lerContracheque(d.texto); if (c.liquido) { revisarContracheque(c); return; } }
      abrirComprovante(MF.lerComprovante(d.texto), d);
    } catch (e) { F.fechar(); F.aviso('Não deu para ler: ' + e.message, true); }
  }

  // Contracheque: mostra proventos, descontos e líquido; lança o líquido como salário.
  const MESN = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  function revisarContracheque(c) {
    const C = window.MFC; const bonito = (x) => (C ? C.nomeBonito(x) : x);
    const ref = c.mes ? MESN[c.mes - 1] + '/' + c.ano : '';
    const empresa = c.empresa ? bonito(c.empresa) : 'Empresa';
    const box = mk('div', 'fz-cc');
    box.append(mk('b', null, empresa + (ref ? ' · ' + ref : '')));
    const tab = mk('div', 'fz-cc-t');
    const lin = (a, b, cls) => { const r = mk('div', 'fz-cc-i' + (cls ? ' ' + cls : '')); r.append(mk('span', null, a), mk('span', null, b)); tab.appendChild(r); };
    c.itens.filter((i) => !i.desconto).forEach((i) => lin(bonito(i.desc), '+ ' + brl(i.valor)));
    c.itens.filter((i) => i.desconto).forEach((i) => lin(bonito(i.desc), '− ' + brl(i.valor), 'fz-cc-d'));
    lin('Bruto', brl(c.bruto), 'fz-cc-s'); lin('Descontos', '− ' + brl(c.totDesc != null ? c.totDesc : c.descontos), 'fz-cc-s'); lin('Salário líquido', brl(c.liquido), 'fz-cc-l');
    box.appendChild(tab);
    box.appendChild(mk('span', c.confere ? 'fz-f-d' : 'fz-ocr-warn', c.confere ? 'A conta do contracheque bate: bruto − descontos = líquido.' : 'Algum valor não bateu na leitura. Confira o líquido antes de salvar.'));
    // Dicas sobre o que pesa.
    const dicas = [];
    const ad = c.itens.find((i) => i.desconto && /adiantamento/i.test(i.desc));
    if (ad) dicas.push('O adiantamento de ' + brl(ad.valor) + ' já foi pago antes, no meio do mês. Se ele ainda não está lançado, lance como receita separada.');
    const emp = c.itens.filter((i) => i.desconto && /consign|cr[eé]dito do trabalhador|empr[eé]stimo/i.test(i.desc));
    if (emp.length) dicas.push(emp.map((i) => bonito(i.desc) + ' (' + brl(i.valor) + ')').join(', ') + ' é empréstimo descontado no salário. Vale cadastrar em Dívidas para acompanhar quantas parcelas faltam.');
    const med = c.itens.filter((i) => i.desconto && /m[eé]dic|plano|odonto|copart/i.test(i.desc)).reduce((a, i) => a + i.valor, 0);
    if (med > 0) dicas.push('Saúde descontada no salário: ' + brl(med) + ' neste mês.');
    dicas.forEach((t) => box.appendChild(mk('span', 'fz-f-d fz-sug', t)));
    // Já existe receita parecida (ex.: veio pelo extrato)?
    const hj = isoHoje();
    const ja = F.rows('receitas').find((r) => typeof r['Valor líquido recebido'] === 'number' && Math.abs(r['Valor líquido recebido'] - c.liquido) < 0.01 && typeof r['Data do recebimento'] === 'string' && Math.abs(new Date(r['Data do recebimento']) - new Date(hj)) < 20 * 864e5);
    const obs = ['Contracheque' + (ref ? ' ' + ref : ''), 'bruto ' + brl(c.bruto), 'descontos ' + brl(c.totDesc != null ? c.totDesc : c.descontos) + ' (' + c.itens.filter((i) => i.desconto).map((i) => bonito(i.desc) + ' ' + brl(i.valor)).join('; ') + ')'].join(' · ');
    F.formulario('receita', {valor: c.liquido.toFixed(2).replace('.', ','), origem: empresa + ' (salário)', tipo: 'Salário', titular: c.nome ? bonito(c.nome) : undefined, obs});
    const f = document.querySelector('#fz-modal form');
    if (f) { if (ja) f.prepend(mk('div', 'fz-ocr-av fz-ocr-warn', 'Já existe uma entrada de ' + brl(c.liquido) + ' em ' + dtc(ja['Data do recebimento']) + '. Se é este salário, não precisa salvar de novo.')); f.prepend(box); }
  }

  function abrirComprovante(c, d) {
    const anexo = d && d.blob ? {blob: d.blob, ext: d.ext} : null;
    const para = c.para && window.MFC ? window.MFC.nomeBonito(c.para) : (c.para || '');
    F.formulario('comprovante', {valor: c.valor ? c.valor.toFixed(2).replace('.', ',') : '', data: c.data || undefined, forma: c.forma, cat: c.cat || 'Outros', para});
    F.anexo = anexo;
    const f = document.querySelector('#fz-modal-c .fz-form');
    const ok = c.valor && c.data;
    if (f && !ok) f.prepend(mk('div', 'fz-ocr-av fz-ocr-warn', 'Não consegui ler tudo. Complete os campos.'));
    if (ok && jaGasto(c.data, c.valor) && f) f.prepend(mk('div', 'fz-ocr-av fz-ocr-warn', 'Já existe um gasto de ' + brl(c.valor) + ' em ' + dtc(c.data) + '. Veja se não é repetido.'));
  }

  function revisarCupom(c, d) {
    const v = c.pago != null ? c.pago : c.total;
    const info = mk('div', 'fz-cupom');
    info.append(mk('b', null, c.loja || 'Cupom fiscal'), mk('span', null, (c.data ? dtc(c.data) + ' · ' : '') + (c.itens.length ? c.itens.length + ' itens · ' : '') + 'total ' + brl(v) + (c.desconto ? ' (desconto ' + brl(c.desconto) + ')' : '')));
    if (c.faltaram) info.appendChild(mk('span', 'fz-ocr-warn', 'Li ' + (c.qtdCupom - c.faltaram) + ' de ' + c.qtdCupom + ' itens. ' + (c.faltaram === 1 ? 'O que faltou entrou' : 'Os ' + c.faltaram + ' que faltaram entraram juntos') + ' como um item em Outros, para o total bater. Me mande esse PDF para eu ajustar a leitura.'));
    const lst = mk('div', 'fz-cupom-l');
    c.itens.slice(0, 120).forEach((i) => { const r = mk('div', 'fz-cupom-i'); r.append(mk('span', null, i.desc), mk('span', null, brl(i.vtotal))); lst.appendChild(r); });
    const dup = v && c.data && jaGasto(c.data, v);
    const ckG = mk('input'); ckG.type = 'checkbox'; ckG.checked = !dup;
    const labG = mk('label', 'fz-ck'); labG.append(ckG, mk('span', null, dup ? 'Lançar como gasto (já existe um gasto desse valor nesse dia)' : 'Lançar também como gasto (' + brl(v) + ')'));
    const forma = mk('select', 'fz-in'); F.FORMAS.forEach((x) => { const o = mk('option', null, x); o.value = x; forma.appendChild(o); });
    const labF = mk('label', 'fz-f'); labF.append(mk('span', 'fz-f-l', 'Como pagou'), forma);
    const bt = mk('button', 'fz-btn', c.itens.length ? 'Salvar os ' + c.itens.length + ' itens' : 'Salvar'); bt.type = 'button';
    bt.onclick = async () => {
      bt.disabled = true; bt.textContent = 'Salvando…';
      try {
        await G.acrescentarVarios('alimentacao', itensParaCompras(c));
        if (ckG.checked && v) {
          let obs = ''; if (d && d.blob) { try { obs = await G.enviarArquivo(d.blob, 'cupom ' + (c.data || '') + ' ' + String(v).replace('.', ',') + (d.ext || '')); } catch (e) {} }
          const cat = chute(c.loja) === 'Outros' ? 'Alimentação' : chute(c.loja);
          await G.acrescentar('despesas', {ID: F.proxId('despesas', 'D'), Data: F.paraPlanilha(c.data || isoHoje()), Categoria: cat, Subcategoria: cat === 'Alimentação' ? 'Supermercado' : '', 'Descrição': F.texto(c.loja || 'Compra'), Valor: v, 'Forma de pagamento': forma.value, Tipo: F.TIPO[cat] || 'Essencial', 'Observação': obs});
        }
        F.fechar(); F.aviso('Cupom salvo' + (c.itens.length ? ' com ' + c.itens.length + ' itens' : '')); await F.recarregar();
      } catch (e) { bt.disabled = false; bt.textContent = 'Salvar'; F.aviso('Não salvou: ' + e.message, true); }
    };
    F.abrirModal('Cupom fiscal', [info, c.itens.length ? lst : mk('p', 'fz-hint', 'Não consegui ler os itens deste cupom pela foto. Para ter os itens, salve a consulta da SEFAZ em PDF e envie o PDF.'), labF, labG, bt]);
  }

  // ---------- Extrato ----------
  function revisarExtrato(movs, nome, saldo, texto) {
    // Conta do extrato: escolhe sozinho pelo nome do banco que aparece no arquivo.
    const contas = [...new Set(F.rows('saldos').map((r) => r.Conta).filter((c) => c && !/vale|alimenta/i.test(String(c))))];
    const fonte = String(nome || '') + ' ' + String(texto || '').slice(0, 3000);
    const BANCOS = ['Bradesco', 'Santander', 'Nubank', 'Itaú', 'Itau', 'Caixa', 'Banco do Brasil', 'Inter', 'PicPay', 'Mercado Pago', 'C6', 'Sicredi', 'Sicoob', 'BTN', 'Neon', 'PagBank'];
    const banco = BANCOS.find((b) => new RegExp('(^|[^a-zà-ú])' + b.replace(/ /g, '\\s*') + '($|[^a-zà-ú])', 'i').test(fonte));
    const conta = mk('select', 'fz-in');
    const opts = contas.slice(); if (banco && !opts.some((c) => c.toLowerCase().includes(banco.toLowerCase()))) opts.push(banco);
    opts.forEach((c) => { const o = mk('option', null, c); o.value = c; conta.appendChild(o); });
    const oN = mk('option', null, 'Outra conta…'); oN.value = '__nova'; conta.appendChild(oN);
    const nova = mk('input', 'fz-in'); nova.placeholder = 'Nome da conta (ex.: Nubank)'; nova.hidden = true;
    const pre = banco && opts.find((c) => c.toLowerCase().includes(banco.toLowerCase()));
    if (pre) conta.value = pre; else if (!opts.length) { conta.value = '__nova'; nova.hidden = false; }
    conta.addEventListener('change', () => { nova.hidden = conta.value !== '__nova'; });
    const contaNome = () => (conta.value === '__nova' ? nova.value.trim() : conta.value);
    const labC = mk('label', 'fz-f'); labC.append(mk('span', 'fz-f-l', 'De qual conta é este extrato?'), conta, nova);
    let ckSaldo = null; const extras = [];
    if (saldo && typeof saldo.valor === 'number') {
      let dataS = saldo.data || movs.reduce((a, m) => (m.data > a ? m.data : a), ''); if (dataS > isoHoje()) dataS = isoHoje();
      saldo.data = dataS;
      const box = mk('label', 'fz-f fz-f-chk'); ckSaldo = mk('input'); ckSaldo.type = 'checkbox'; ckSaldo.checked = true;
      box.append(ckSaldo, mk('span', null, 'Atualizar o saldo da conta para ' + brl(saldo.valor) + (dataS ? ' (saldo do extrato em ' + dtc(dataS) + ')' : ' (saldo no fim do extrato)')));
      extras.push(box);
    }
    const lista = mk('div', 'fz-ext-l'); let nD = 0;
    const itens = movs.slice().sort((a, b) => a.data.localeCompare(b.data)).map((m) => {
      const dup = m.valor < 0 ? jaGasto(m.data, Math.abs(m.valor)) : jaEntrada(m.data, m.valor); if (dup) nD++;
      const futuro = m.data > isoHoje();
      const lin = mk('label', 'fz-ext-i' + (dup ? ' fz-ext-dup' : ''));
      const ck = mk('input'); ck.type = 'checkbox'; ck.checked = !dup;
      const info = mk('div', 'fz-ext-t'); info.append(mk('b', null, m.desc), mk('span', null, dtc(m.data) + (dup ? ' · já lançado' : futuro ? ' · o banco lançou para o próximo dia útil; entra com a data de hoje' : '')));
      if (futuro) m.data = isoHoje();
      const val = mk('span', 'fz-ext-v ' + (m.valor < 0 ? 'fz-neg-t' : 'fz-pos-t'), (m.valor < 0 ? '− ' : '+ ') + brl(Math.abs(m.valor)));
      const topo = mk('div', 'fz-ext-top'); topo.append(ck, info, val); lin.appendChild(topo);
      const sel = m.valor < 0 ? selCat(chute(m.desc)) : null; if (sel) lin.appendChild(sel);
      lista.appendChild(lin); return {m, ck, sel};
    });
    const resumo = mk('p', 'fz-hint', movs.length + ' movimentações em "' + nome + '"' + (nD ? ' · ' + nD + ' já estavam lançadas (desmarcadas)' : '') + '. Saídas viram gastos; entradas viram dinheiro que entrou. Confira a categoria de cada gasto.');
    const bt = mk('button', 'fz-btn', nD === movs.length ? 'Só atualizar o saldo' : 'Lançar as marcadas'); bt.type = 'button';
    // Desfazer: apaga o que já tinha entrado deste extrato, para importar de novo do zero.
    const veioDoExtrato = (id, r) => /extrato/i.test(String(r['Observação'] || '')) && movs.some((m) => (m.valor < 0) === (id === 'despesas') && perto(id === 'despesas' ? r.Data : r['Data do recebimento'], m.data) && Math.abs((id === 'despesas' ? r.Valor : r['Valor líquido recebido']) - Math.abs(m.valor)) < 0.005);
    const antigos = [].concat(F.rows('despesas').filter((r) => veioDoExtrato('despesas', r)).map((r) => ['despesas', r]), F.rows('receitas').filter((r) => veioDoExtrato('receitas', r)).map((r) => ['receitas', r]));
    const desfaz = mk('button', 'fz-btn fz-btn-del'); desfaz.type = 'button'; desfaz.hidden = !antigos.length;
    const desfazT = document.createTextNode('Apagar os ' + antigos.length + ' lançamentos que vieram deste extrato');
    desfaz.append(window.IC('lixeira'), desfazT);
    desfaz.onclick = async () => {
      if (desfaz.dataset.ok !== '1') { desfaz.dataset.ok = '1'; desfazT.textContent = 'Toque de novo para apagar ' + antigos.length + ' lançamentos'; return; }
      desfaz.disabled = true; desfazT.textContent = 'Apagando…';
      try {
        for (const id of ['despesas', 'receitas']) { const ls = antigos.filter((x) => x[0] === id).map((x) => x[1]._linha).sort((a, b) => b - a); for (const l of ls) await G.apagar(id, l); }
        F.fechar(); await F.recarregar(); F.aviso(antigos.length + ' lançamentos do extrato apagados. Pode importar de novo.');
      } catch (e) { desfaz.disabled = false; desfazT.textContent = 'Tentar apagar de novo'; F.aviso('Não apagou: ' + e.message, true); }
    };
    bt.onclick = async () => {
      const marc = itens.filter((x) => x.ck.checked);
      const querSaldo = ckSaldo && ckSaldo.checked && contaNome();
      if (!marc.length && !querSaldo) { F.aviso('Nenhuma movimentação marcada.', true); return; }
      bt.disabled = true; bt.textContent = 'Lançando ' + marc.length + '…';
      try {
        let nd = Number(String(F.proxId('despesas', 'D')).slice(1)); let nr = Number(String(F.proxId('receitas', 'R')).slice(1));
        const gastos = []; const entradas = [];
        marc.forEach(({m, sel}) => {
          if (m.valor < 0) gastos.push({ID: 'D' + String(nd++).padStart(3, '0'), Data: F.paraPlanilha(m.data), Categoria: sel.value, 'Descrição': F.texto(m.desc), Valor: Math.abs(m.valor), 'Forma de pagamento': /pix/i.test(m.desc) ? 'Pix' : /d[eé]bito/i.test(m.desc) ? 'Cartão de débito' : '', Tipo: F.TIPO[sel.value] || 'Discricionária', 'Observação': 'Extrato ' + F.texto(contaNome() || '')});
          else entradas.push({ID: 'R' + String(nr++).padStart(3, '0'), 'Data do recebimento': F.paraPlanilha(m.data), Origem: F.texto(m.desc), Tipo: 'Outros', 'Valor líquido recebido': m.valor, 'Conta de destino': F.texto(contaNome() || ''), 'Situação': 'Recebido', 'Observação': 'Extrato'});
        });
        if (gastos.length) await G.acrescentarVarios('despesas', gastos);
        if (entradas.length) await G.acrescentarVarios('receitas', entradas);
        let msg = gastos.length + ' gastos e ' + entradas.length + ' entradas lançados';
        if (querSaldo) {
          // O saldo vem do próprio extrato: é o número que o banco mostra.
          const ex = F.rows('saldos').find((r) => String(r.Conta || '').trim().toLowerCase() === contaNome().toLowerCase());
          const dsEx = ex && typeof ex['Data do saldo'] === 'string' ? ex['Data do saldo'] : '';
          if (dsEx && saldo.data && dsEx > saldo.data) { msg += ' · saldo não mudou: o extrato é de ' + dtc(saldo.data) + ' e o saldo da conta é mais recente'; F.fechar(); F.aviso(msg); await F.recarregar(); return; }
          const obj = {Saldo: saldo.valor, 'Data do saldo': F.paraPlanilha(saldo.data || new Date().toISOString().slice(0, 10))};
          if (ex) await G.alterar('saldos', ex._linha, obj); else await G.acrescentar('saldos', Object.assign({Conta: F.texto(contaNome())}, obj));
          msg += ' · saldo do ' + contaNome() + ': ' + brl(saldo.valor);
        } else if (contaNome() && F.ajustarSaldo) {
          // Sem saldo no extrato: soma e subtrai as movimentações no saldo da conta.
          const ex = F.rows('saldos').find((r) => String(r.Conta || '').trim().toLowerCase() === contaNome().toLowerCase());
          const ds = ex && typeof ex['Data do saldo'] === 'string' ? ex['Data do saldo'] : '';
          const liq = marc.filter((x) => !ds || x.m.data >= ds).reduce((a, x) => a + x.m.valor, 0);
          if (liq) await F.ajustarSaldo(contaNome(), Math.round(liq * 100) / 100);
        }
        F.fechar(); F.aviso(msg); await F.recarregar();
      } catch (e) { bt.disabled = false; bt.textContent = 'Lançar as marcadas'; F.aviso('Não lançou: ' + e.message, true); }
    };
    const pe = mk('div', 'fz-m-pe'); pe.append(bt);
    F.abrirModal('Conferir o extrato', [resumo, labC, ...extras, pe, lista, desfaz], 'arquivo');
  }

  // ---------- Conversa do WhatsApp (.zip) ----------
  async function whatsZip(bytes, nome) {
    let Z;
    try { const J = await jszip(); Z = await J.loadAsync(bytes); } catch (e) { F.aviso('Não consegui abrir o arquivo: ' + e.message, true); return; }
    const arqs = Object.keys(Z.files).filter((n) => !Z.files[n].dir);
    const txtN = arqs.find((n) => /\.txt$/i.test(n));
    const chat = txtN ? MF.lerChatWhats(await Z.file(txtN).async('string')) : {};
    const candidatos = arqs.filter((n) => n !== txtN && !/\.(webp|opus|mp4|vcf|ogg|m4a|3gp|aac)$/i.test(n));
    if (!candidatos.length) { F.aviso('Não encontrei comprovantes nessa conversa. Exporte com "Incluir mídia".', true); return; }
    let ult = null; try { ult = localStorage.getItem('mf-whats-ate'); } catch (e) {}
    const datas = candidatos.map((n) => (chat[n] || {}).data).filter(Boolean).sort();
    const trinta = new Date(); trinta.setDate(trinta.getDate() - 30);
    const de = mk('input', 'fz-in'); de.type = 'date'; de.value = ult || trinta.toISOString().slice(0, 10);
    const dd = (s) => s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4);
    const lab = mk('label', 'fz-f'); lab.append(mk('span', 'fz-f-l', 'Ler os arquivos enviados a partir de'), de, mk('span', 'fz-f-d', candidatos.length + ' arquivos na conversa' + (datas.length ? ', de ' + dd(datas[0]) + ' a ' + dd(datas[datas.length - 1]) : '') + (ult ? '. Da última vez você importou até ' + dd(ult) + '.' : '.')));
    const bt = mk('button', 'fz-btn', 'Ler comprovantes'); bt.type = 'button';
    bt.onclick = () => processarZip(Z, chat, candidatos.filter((n) => !de.value || !(chat[n] && chat[n].data < de.value)));
    F.abrirModal('Conversa do WhatsApp', [mk('p', 'fz-hint', 'Vou ler as fotos e PDFs da conversa, achar os comprovantes e cupons e juntar cada cupom com o pagamento de mesmo valor.'), lab, bt]);
  }

  async function processarZip(Z, chat, lista) {
    if (!lista.length) { F.aviso('Nenhum arquivo nesse período.', true); return; }
    const pr = progresso('Lendo ' + lista.length + ' arquivos');
    const comps = []; const cupons = []; const extratos = []; let falhas = 0;
    for (let i = 0; i < lista.length; i++) {
      const n = lista[i]; pr.txt('Lendo ' + (i + 1) + ' de ' + lista.length + '…'); pr.pct(i / lista.length);
      try {
        const b = await Z.file(n).async('uint8array');
        if (!ehPDF(b) && !ehImg(b)) continue;
        const d = await lerDocumento(b);
        const info = chat[n] || {};
        if (d.tipo === 'nfce') { const c = MF.lerNFCe(d.linhas, d.linhas ? null : d.texto); c.d = d; if (!c.data) c.data = info.data; cupons.push(c); }
        else if (d.tipo === 'extrato' && d.linhas) { extratos.push(...MF.extratoPDF(d.linhas)); }
        else if (d.tipo === 'comprovante') { const c = MF.lerComprovante(d.texto); if (!c.valor) { falhas++; continue; } c.d = d; c.quem = info.quem; if (!c.data) c.data = info.data; comps.push(c); }
      } catch (e) { falhas++; }
    }
    MF.parear(comps, cupons);
    cupons.filter((c) => !c.pareado).forEach((c) => { const v = c.pago != null ? c.pago : c.total; if (v) comps.push({valor: v, data: c.data, para: c.loja, cupom: c, soCupom: true, forma: '', d: c.d}); });
    const vistos = new Set();
    comps.forEach((c) => { const k = c.data + '|' + c.valor + '|' + (c.para || ''); c.repetido = vistos.has(k); vistos.add(k); });
    comps.sort((a, b) => String(a.data).localeCompare(String(b.data)));
    revisarWhats(comps, extratos, falhas, lista, chat);
  }

  function revisarWhats(comps, extratos, falhas, lista, chat) {
    if (!comps.length && !extratos.length) { F.fechar(); F.aviso('Não reconheci comprovantes nesses arquivos.' + (falhas ? ' (' + falhas + ' não deram para ler)' : ''), true); return; }
    if (!comps.length) { revisarExtrato(extratos, 'extrato da conversa'); return; }
    const lst = mk('div', 'fz-ext-l'); let nD = 0;
    const itens = comps.map((c) => {
      const dup = c.repetido || (c.data && jaGasto(c.data, c.valor)); if (dup) nD++;
      const lin = mk('label', 'fz-ext-i' + (dup ? ' fz-ext-dup' : ''));
      const ck = mk('input'); ck.type = 'checkbox'; ck.checked = !dup;
      const info = mk('div', 'fz-ext-t');
      info.append(mk('b', null, c.para || 'Comprovante'), mk('span', null, [dtc(c.data), c.quem, c.forma, dup ? (c.repetido ? 'repetido na conversa' : 'já lançado') : ''].filter(Boolean).join(' · ')));
      if (c.cupom) info.appendChild(mk('span', 'fz-ext-cupom', '' + (c.soCupom ? 'cupom' : 'com cupom') + (c.cupom.itens && c.cupom.itens.length ? ' · ' + c.cupom.itens.length + ' itens' : '')));
      const val = mk('span', 'fz-ext-v fz-neg-t', '− ' + brl(c.valor));
      const topo = mk('div', 'fz-ext-top'); topo.append(ck, info, val); lin.appendChild(topo);
      const sel = selCat(c.cat || (c.cupom ? (chute(c.cupom.loja) === 'Outros' ? 'Alimentação' : chute(c.cupom.loja)) : chute(c.para))); lin.appendChild(sel);
      lst.appendChild(lin); return {c, ck, sel};
    });
    const contasW = F.rows('saldos').map((r) => r.Conta).filter((x) => x && !/vale|alimenta/i.test(String(x)));
    const contaW = mk('select', 'fz-in'); contasW.concat(['Não mexer no saldo']).forEach((x) => { const o = mk('option', null, x); o.value = x; contaW.appendChild(o); });
    const labW = mk('label', 'fz-f'); labW.append(mk('span', 'fz-f-l', 'Os Pix e débitos saíram de qual conta?'), contaW, mk('span', 'fz-f-d', 'O saldo dessa conta diminui sozinho.'));
    const guardar = mk('input'); guardar.type = 'checkbox'; guardar.checked = true;
    const labS = mk('label', 'fz-ck'); labS.append(guardar, mk('span', null, 'Guardar os comprovantes no meu Drive (pasta Mordomo Fiel - Comprovantes)'));
    const nC = comps.filter((c) => c.cupom).length;
    const resumo = mk('p', 'fz-hint', comps.length + ' comprovantes encontrados' + (nC ? ', ' + nC + ' com cupom fiscal' : '') + (nD ? ' · ' + nD + ' repetidos ou já lançados (desmarcados)' : '') + (falhas ? ' · ' + falhas + ' arquivos não deram para ler' : '') + '. Confira a categoria de cada um.');
    const bt = mk('button', 'fz-btn', 'Lançar os marcados'); bt.type = 'button';
    bt.onclick = async () => {
      const marc = itens.filter((x) => x.ck.checked);
      if (!marc.length) { F.aviso('Nenhum comprovante marcado.', true); return; }
      bt.disabled = true;
      try {
        let nd = Number(String(F.proxId('despesas', 'D')).slice(1)); const gastos = []; const compras = [];
        for (let i = 0; i < marc.length; i++) {
          const {c, sel} = marc[i]; bt.textContent = 'Lançando ' + (i + 1) + ' de ' + marc.length + '…';
          let obs = '';
          if (guardar.checked && c.d && c.d.blob) { try { obs = await G.enviarArquivo(c.d.blob, (c.soCupom ? 'cupom ' : 'comprovante ') + (c.data || '') + ' ' + String(c.valor).replace('.', ',') + (c.d.ext || '')); } catch (e) {} }
          if (guardar.checked && c.cupom && !c.soCupom && c.cupom.d && c.cupom.d.blob) { try { const l2 = await G.enviarArquivo(c.cupom.d.blob, 'cupom ' + (c.data || '') + (c.cupom.d.ext || '')); obs = obs ? obs + ' | cupom: ' + l2 : l2; } catch (e) {} }
          const mexe = contasW.includes(contaW.value) && !/cr[eé]dito|vale/i.test(String(c.forma || ''));
          gastos.push({ID: 'D' + String(nd++).padStart(3, '0'), Data: F.paraPlanilha(c.data || isoHoje()), 'Quem pagou': F.texto(c.quem || ''), Categoria: sel.value, Subcategoria: c.cupom && sel.value === 'Alimentação' ? 'Supermercado' : '', 'Descrição': F.texto(c.para || 'Pagamento'), Valor: c.valor, 'Forma de pagamento': c.forma || '', Tipo: F.TIPO[sel.value] || 'Discricionária', 'Observação': [obs, mexe ? 'Saiu de: ' + contaW.value : ''].filter(Boolean).join(' · '), _mexe: mexe, _data: c.data || isoHoje()});
          if (c.cupom) compras.push(...itensParaCompras(c.cupom));
        }
        const exW = F.rows('saldos').find((r) => r.Conta === contaW.value); const dsW = exW && typeof exW['Data do saldo'] === 'string' ? exW['Data do saldo'] : '';
        const tiraW = gastos.filter((g) => g._mexe && (!dsW || g._data >= dsW)).reduce((a, g) => a + (Number(g.Valor) || 0), 0);
        gastos.forEach((g) => { delete g._mexe; delete g._data; });
        await G.acrescentarVarios('despesas', gastos);
        if (tiraW && F.ajustarSaldo) await F.ajustarSaldo(contaW.value, -Math.round(tiraW * 100) / 100);
        if (compras.length) await G.acrescentarVarios('alimentacao', compras);
        const ultData = lista.map((n) => (chat[n] || {}).data).filter(Boolean).sort().pop();
        if (ultData) { try { localStorage.setItem('mf-whats-ate', ultData); } catch (e) {} }
        F.fechar(); F.aviso('' + gastos.length + ' gastos lançados' + (compras.length ? ' e ' + compras.length + ' itens de cupom' : ''));
        await F.recarregar();
        if (extratos.length) revisarExtrato(extratos, 'extrato da conversa');
      } catch (e) { bt.disabled = false; bt.textContent = 'Lançar os marcados'; F.aviso('Não lançou: ' + e.message, true); }
    };
    const peW = mk('div', 'fz-m-pe'); peW.append(bt);
    F.abrirModal('Conferir os comprovantes', [resumo, ...(contasW.length ? [labW] : []), labS, peW, lst], 'conversa');
  }

  // ---------- QR code do cupom fiscal (NFC-e) ----------
  // Lê o QR de uma imagem/vídeo: usa o leitor do próprio celular (BarcodeDetector) e, se não houver, a biblioteca jsQR.
  let detector = null;
  async function lerQR(fonte) {
    try {
      if (!detector && 'BarcodeDetector' in window) { const f = await window.BarcodeDetector.getSupportedFormats(); if (f.includes('qr_code')) detector = new window.BarcodeDetector({formats: ['qr_code']}); }
      if (detector) { const r = await detector.detect(fonte); if (r && r[0]) return r[0].rawValue; return null; }
    } catch (e) { /* cai para o jsQR */ }
    const jsQR = await script(LIBS.qr, 'jsQR');
    const w = fonte.videoWidth || fonte.width; const h = fonte.videoHeight || fonte.height; if (!w || !h) return null;
    const esc = Math.min(1, 1000 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * esc); c.height = Math.round(h * esc);
    const ctx = c.getContext('2d', {willReadFrequently: true}); ctx.drawImage(fonte, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height); const r = jsQR(d.data, c.width, c.height, {inversionAttempts: 'attemptBoth'});
    return r ? r.data : null;
  }
  // Separa o que vem dentro do QR da NFC-e (chave de 44 dígitos; offline traz também dia e total).
  function dadosNFCe(txt) {
    const t = String(txt || ''); const m = t.match(/[?&]p=([^&#]+)/i); const p = m ? decodeURIComponent(m[1]).split('|') : [];
    const chave = (p[0] || t).replace(/\D/g, '').match(/\d{44}/);
    if (!chave) return null;
    const k = chave[0]; const o = {url: /^https?:/i.test(t) ? t : '', chave: k, ano: '20' + k.slice(2, 4), mes: k.slice(4, 6), cnpj: k.slice(6, 20), numero: String(Number(k.slice(25, 34)))};
    if (p.length >= 8) { const dia = (p[3] || '').padStart(2, '0'); const v = Number(String(p[4] || '').replace(',', '.')); if (/^\d{2}$/.test(dia)) o.data = o.ano + '-' + o.mes + '-' + dia; if (v > 0) o.valor = v; }
    return o;
  }
  const fmtCNPJ = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  function mostrarNFCe(txt, depois) {
    const n = dadosNFCe(txt);
    if (!n) { F.abrirModal('QR code lido', [mk('p', 'fz-hint', 'Não é o QR de um cupom fiscal. Conteúdo: ' + String(txt).slice(0, 200))], 'qr'); return; }
    const info = mk('div', 'fz-mes-ls');
    const l = (a, b) => { const d = mk('div', 'fz-mes-l'); d.append(mk('span', null, a), mk('b', null, b)); return d; };
    info.append(l('Nota nº', n.numero), l('CNPJ da loja', fmtCNPJ(n.cnpj)), l('Emitida em', n.data ? dtc(n.data) + '/' + n.ano : n.mes + '/' + n.ano));
    if (n.valor) info.appendChild(l('Total', brl(n.valor)));
    const passos = mk('ol', 'fz-passos');
    ['Toque em "Abrir a nota na SEFAZ".', 'Se aparecer "Não sou robô", marque a caixinha.', 'Na nota, toque em compartilhar (ou baixar o PDF) e escolha o Mordomo Fiel. Se baixou, envie pelo botão Extrato.', 'O app lê todos os itens e preços e lança a compra.'].forEach((x) => passos.appendChild(mk('li', null, x)));
    const itens = [mk('p', 'fz-hint', 'Cupom fiscal encontrado. A forma mais certa de lançar todos os itens é pela nota na SEFAZ:'), info, passos];
    if (n.url) { const a = mk('a', 'fz-btn', 'Abrir a nota na SEFAZ'); a.href = n.url; a.target = '_blank'; a.rel = 'noopener'; a.style.display = 'block'; a.style.textAlign = 'center'; a.style.textDecoration = 'none'; itens.push(a); }
    else itens.push(mk('p', 'fz-hint', 'Chave de acesso: ' + n.chave.replace(/(\d{4})/g, '$1 ').trim()));
    const tot = mk('button', 'fz-btn fz-btn-sec', n.valor ? 'Lançar só o total agora (' + brl(n.valor) + ')' : 'Lançar só o total agora (digito o valor)'); tot.type = 'button';
    tot.onclick = () => F.formulario('gasto', {valor: n.valor ? n.valor.toFixed(2).replace('.', ',') : '', data: n.data || '', cat: 'Alimentação', desc: 'Compra no mercado · nota ' + n.numero});
    itens.push(tot);
    if (depois) { const b = mk('button', 'fz-link', 'Ler a foto mesmo assim'); b.type = 'button'; b.onclick = () => { F.fechar(); depois(); }; itens.push(b); }
    F.abrirModal('Cupom fiscal', itens, 'qr');
  }
  F.mostrarNFCe = mostrarNFCe; F.dadosNFCe = dadosNFCe;

  // Câmera ao vivo: aponta para o QR do cupom (lê sozinho) ou tira a foto de um comprovante.
  async function camera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { escolher('image/*', true); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment', width: {ideal: 1920}, height: {ideal: 1080}}, audio: false}); }
    catch (e) { escolher('image/*', true); return; }
    const tela = mk('div', 'fz-cam'); const v = mk('video'); v.playsInline = true; v.muted = true; v.srcObject = stream;
    const mira = mk('div', 'fz-cam-mira'); const dica = mk('div', 'fz-cam-dica', 'Aponte para o QR code do cupom fiscal');
    const barra = mk('div', 'fz-cam-barra');
    const sair = mk('button', 'fz-cam-b'); sair.type = 'button'; sair.appendChild(window.IC('fechar')); sair.setAttribute('aria-label', 'Fechar');
    const foto = mk('button', 'fz-cam-foto'); foto.type = 'button'; foto.setAttribute('aria-label', 'Tirar foto do comprovante');
    const gal = mk('button', 'fz-cam-b'); gal.type = 'button'; gal.appendChild(window.IC('arquivo')); gal.setAttribute('aria-label', 'Escolher da galeria');
    barra.append(sair, foto, gal);
    const leg = mk('div', 'fz-cam-leg', 'Comprovante de Pix ou cartão: toque no botão para fotografar');
    tela.append(v, mira, dica, leg, barra); document.body.appendChild(tela); document.body.classList.add('fz-trava');
    let vivo = true;
    const fechar = () => { vivo = false; stream.getTracks().forEach((t) => t.stop()); tela.remove(); document.body.classList.remove('fz-trava'); };
    sair.onclick = fechar;
    gal.onclick = () => { fechar(); escolher('image/*,application/pdf'); };
    foto.onclick = () => {
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
      fechar(); c.toBlob(async (b) => { if (b) abrirArquivo(new File([b], 'foto.jpg', {type: 'image/jpeg'})); }, 'image/jpeg', 0.92);
    };
    await v.play().catch(() => {});
    const loop = async () => {
      if (!vivo) return;
      if (v.readyState >= 2) { try { const t = await lerQR(v); if (t && vivo) { if (navigator.vibrate) navigator.vibrate(60); fechar(); mostrarNFCe(t); return; } } catch (e) {} }
      setTimeout(loop, 350);
    };
    loop();
  }
  F.camera = camera;

  // ---------- Entrada única: decide pelo tipo do arquivo ----------
  async function abrirArquivo(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const nome = file.name || '';
    if (ehZIP(bytes) || /\.zip$/i.test(nome)) return whatsZip(bytes, nome);
    if (ehImg(bytes)) {
      // Foto com QR de cupom fiscal: oferece o caminho da SEFAZ (lê todos os itens certinho).
      try {
        const bmp = await createImageBitmap(new Blob([bytes]));
        const q = await lerQR(bmp);
        if (q && dadosNFCe(q)) return mostrarNFCe(q, () => arquivoUnico(bytes, nome));
      } catch (e) { /* segue para a leitura da foto */ }
    }
    if (ehPDF(bytes) || ehImg(bytes)) return arquivoUnico(bytes, nome);
    let txt = new TextDecoder('utf-8').decode(bytes);
    if (/^\s*\{/.test(txt) && txt.includes('"mordomo"')) return importarDados(txt);
    if (txt.includes('\uFFFD')) txt = new TextDecoder('windows-1252').decode(bytes);
    const movs = MF.lerExtratoTexto(txt);
    if (movs.length) return revisarExtrato(movs, nome, MF.saldoFinal(txt), txt);
    F.aviso('Não reconheci esse arquivo. Envie foto, PDF, extrato (OFX/CSV) ou a conversa do WhatsApp (.zip).', true);
  }
  const escolher = (accept, capture) => {
    const inp = mk('input'); inp.type = 'file'; inp.accept = accept; if (capture) inp.setAttribute('capture', 'environment');
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (f) abrirArquivo(f); };
    inp.click();
  };
  F.abrirArquivo = abrirArquivo;

  // ---------- Importar um arquivo de dados do Mordomo Fiel (.json) ----------
  // Formato: {"mordomo":1, "para":"Nome", "abas": {"saldos":[{Conta, Titular, Saldo, "Data do saldo"}], "pagar":[...], ...}}
  const NOMES = {saldos: 'Saldos das contas', receitas: 'Entradas', despesas: 'Gastos', pagar: 'Contas a pagar', receber: 'Dinheiro a receber', cartoes: 'Cartões', dividas: 'Dívidas', metas: 'Metas', fixas: 'Contas fixas', orcamento: 'Orçamento', alimentacao: 'Compras', reuniao: 'Reunião', pendencias: 'Pendências'};
  const CHAVE = {saldos: 'Conta', cartoes: 'Cartão', dividas: 'Credor', metas: 'Meta', fixas: 'Conta', orcamento: 'Categoria'};
  const PREF = {despesas: 'D', receitas: 'R', pagar: 'P', receber: 'CR'};
  const normal = (x) => String(x == null ? '' : x).trim().toLowerCase();
  const dataIso = (x) => { const m = String(x || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(x || ''); };
  function importarDados(txt) {
    let d; try { d = JSON.parse(txt); } catch (e) { F.aviso('Arquivo de dados com defeito.', true); return; }
    if (!d || d.mordomo !== 1 || !d.abas) { F.aviso('Esse arquivo não é do Mordomo Fiel.', true); return; }
    const planos = [];
    G.ABAS.forEach((a) => {
      const lista = Array.isArray(d.abas[a.id]) ? d.abas[a.id] : []; if (!lista.length) return;
      const exist = F.rows(a.id);
      const novos = lista.filter((o) => {
        if (CHAVE[a.id]) return !exist.some((r) => normal(r[CHAVE[a.id]]) === normal(o[CHAVE[a.id]]));
        const dc = a.dat[0]; const vc = a.din[0]; const nc = a.cols.find((c) => ['Credor', 'Origem', 'Descrição', 'Produto padronizado', 'Assunto', 'Pendência'].includes(c));
        return !exist.some((r) => (!dc || r[dc] === dataIso(o[dc])) && (!vc || Math.abs((r[vc] || 0) - (Number(o[vc]) || 0)) < 0.005) && (!nc || normal(r[nc]) === normal(o[nc])));
      });
      planos.push({a, novos, repetidos: lista.length - novos.length});
    });
    if (!planos.length) { F.aviso('O arquivo não tem lançamentos.', true); return; }
    const tot = planos.reduce((x, p) => x + p.novos.length, 0);
    const intro = mk('p', 'fz-hint', (d.para ? 'Dados de ' + d.para + '. ' : '') + (tot ? 'Confira e toque em Importar. Tudo vai para a sua planilha.' : 'Tudo deste arquivo já está na sua planilha.'));
    const lista = mk('div', 'fz-imp');
    const marcas = [];
    planos.forEach((p) => {
      const lab = mk('label', 'fz-imp-l'); const ck = mk('input'); ck.type = 'checkbox'; ck.checked = p.novos.length > 0; ck.disabled = !p.novos.length;
      const t = mk('span'); t.append(mk('b', null, NOMES[p.a.id] || p.a.aba), mk('small', null, p.novos.length + (p.novos.length === 1 ? ' novo' : ' novos') + (p.repetidos ? ' · ' + p.repetidos + ' já estava(m) na planilha' : '')));
      lab.append(ck, t); lista.appendChild(lab); marcas.push([ck, p]);
    });
    const err = mk('div', 'fz-f-err'); err.hidden = true;
    const bt = mk('button', 'fz-btn', 'Importar ' + tot + ' itens'); bt.type = 'button'; bt.disabled = !tot;
    bt.onclick = async () => {
      bt.disabled = true;
      try {
        let n = 0;
        for (const [ck, p] of marcas) {
          if (!ck.checked || !p.novos.length) continue;
          bt.textContent = 'Importando ' + (NOMES[p.a.id] || p.a.aba).toLowerCase() + '…';
          let base = PREF[p.a.id] ? Number(F.proxId(p.a.id, PREF[p.a.id]).slice(PREF[p.a.id].length)) : 0;
          const objs = p.novos.map((o) => { const x = {}; p.a.cols.forEach((c) => { if (o[c] != null) x[c] = o[c]; }); if (PREF[p.a.id]) x.ID = PREF[p.a.id] + String(base++).padStart(3, '0'); return x; });
          await G.acrescentarVarios(p.a.id, objs); n += objs.length;
        }
        F.fechar(); F.aviso(n + ' itens importados'); await F.recarregar();
      } catch (e) { bt.disabled = false; bt.textContent = 'Tentar de novo'; err.textContent = 'Não importou tudo: ' + e.message; err.hidden = false; }
    };
    F.abrirModal('Importar dados', [intro, lista, err, bt], 'arquivo');
  }
  F.importarDados = importarDados;

  F.extras = [
    {ico: 'camera', tit: 'Câmera: QR do cupom ou foto', acao: () => camera()},
    {ico: 'arquivo', tit: 'PDF ou extrato', acao: () => escolher('.pdf,.ofx,.csv,.txt,.json,application/pdf,text/csv,application/json,image/*')},
    {ico: 'conversa', tit: 'Conversa do WhatsApp', acao: () => escolher('.zip,application/zip')},
  ];

  // ---------- Arquivos compartilhados de outro app (WhatsApp, banco…) ----------
  F.compartilhados = async function () {
    if (!/[?&]compartilhado=1/.test(location.search) || !('caches' in window)) return;
    history.replaceState(null, '', location.pathname);
    try {
      const cache = await caches.open('mf-compartilhado');
      const reqs = await cache.keys();
      if (!reqs.length) return;
      const r = reqs[0];
      const resp = await cache.match(r); const blob = await resp.blob();
      const nome = decodeURIComponent(resp.headers.get('X-Nome') || 'arquivo');
      for (const x of reqs) await cache.delete(x);
      await abrirArquivo(new File([blob], nome, {type: blob.type}));
    } catch (e) { F.aviso('Não consegui abrir o arquivo compartilhado.', true); }
  };
})();
