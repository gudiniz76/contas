'use strict';

/* ============================================================
   Contas da Casa — app simples de controle financeiro.
   Tudo fica salvo NO PRÓPRIO CELULAR (localStorage).
   Nada é enviado para servidor nenhum.
   ============================================================ */

const CHAVE = 'contas-casa-v1';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const CATEGORIAS_PADRAO = ['Supermercado', 'Padaria', 'Farmácia', 'Casa', 'Água', 'Água de beber', 'Fim de semana', 'Lavanderia', 'Roupa', 'Cachorro', 'Gás', 'Pessoais', 'Outros'];

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const R = v => moeda.format(v || 0);
const $ = s => document.querySelector(s);

/* ---------- Datas (sempre no fuso local, formato AAAA-MM-DD) ---------- */
function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const mesDe = iso => iso.slice(0, 7);
function somaMes(mes, n) {
  let [a, m] = mes.split('-').map(Number);
  m += n;
  while (m > 12) { m -= 12; a++; }
  while (m < 1) { m += 12; a--; }
  return `${a}-${String(m).padStart(2, '0')}`;
}
function nomeMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]} ${a}`;
}
function dataCurta(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}
function diaSemana(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const t = new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const diasNoMes = mes => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };

/* ---------- Valores em reais: aceita "1.234,56", "12,5", "12.50" ---------- */
function lerValor(txt) {
  if (txt == null) return null;
  let s = String(txt).replace(/[R$\s]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
const valorParaCampo = v => (v == null ? '' : String(v.toFixed(2)).replace('.', ','));

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- Dados ---------- */
function estadoVazio() {
  return { versao: 1, contas: [], pagamentos: {}, gastos: [], categorias: [...CATEGORIAS_PADRAO], caixinhas: [], saldos: [], ultimoBackup: null, iniciado: false };
}
let dados = carregar();
let aba = 'resumo';
let mesAtual = mesDe(hojeISO());

function carregar() {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (bruto) return Object.assign(estadoVazio(), JSON.parse(bruto));
  } catch (e) { console.error(e); }
  return estadoVazio();
}
function salvar() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(dados));
  } catch (e) {
    alert('Não consegui salvar no celular. Faça um backup agora em Ajustes.');
  }
}

/* ---------- Regras das contas fixas ---------- */
function pagamento(mes, contaId) { return (dados.pagamentos[mes] || {})[contaId] || null; }

function contasDoMes(mes) {
  const pagos = dados.pagamentos[mes] || {};
  return dados.contas
    .filter(c => c.ativa || pagos[c.id])
    .sort((a, b) => (a.venc ?? 99) - (b.venc ?? 99) || a.nome.localeCompare(b.nome));
}

function situacao(conta, mes) {
  const pg = pagamento(mes, conta.id);
  if (pg) return { tipo: 'ok', texto: pg.data ? `Paga em ${dataCurta(pg.data)}` : 'Paga' };
  const hoje = hojeISO();
  const mesHoje = mesDe(hoje);
  if (mes < mesHoje) return { tipo: 'neutra', texto: 'Sem registro' };
  if (mes > mesHoje || conta.venc == null) return { tipo: 'neutra', texto: conta.venc ? `Vence dia ${conta.venc}` : 'A pagar' };
  const diaHoje = Number(hoje.slice(8));
  const venc = Math.min(conta.venc, diasNoMes(mes));
  if (venc < diaHoje) return { tipo: 'atrasada', texto: `Venceu dia ${venc}` };
  if (venc === diaHoje) return { tipo: 'logo', texto: 'Vence hoje' };
  if (venc - diaHoje <= 3) return { tipo: 'logo', texto: `Vence em ${venc - diaHoje} dia${venc - diaHoje > 1 ? 's' : ''}` };
  return { tipo: 'neutra', texto: `Vence dia ${venc}` };
}

function resumoContas(mes) {
  let pago = 0, previsto = 0, nPagas = 0;
  const lista = contasDoMes(mes);
  for (const c of lista) {
    const pg = pagamento(mes, c.id);
    if (pg) { pago += pg.valor || 0; nPagas++; }
    else if (c.ativa) previsto += c.valor || ultimoValorPago(c.id) || 0;
  }
  return { pago, previsto, nPagas, total: lista.length };
}

function ultimoValorPago(contaId) {
  const meses = Object.keys(dados.pagamentos).sort().reverse();
  for (const m of meses) { const pg = dados.pagamentos[m][contaId]; if (pg && pg.valor) return pg.valor; }
  return null;
}

const gastosDoMes = mes => dados.gastos.filter(g => mesDe(g.data) === mes).sort((a, b) => b.data.localeCompare(a.data) || (b.criado || 0) - (a.criado || 0));
const soma = (arr, f = x => x.valor) => arr.reduce((t, x) => t + (f(x) || 0), 0);

function porCategoria(gastos) {
  const mapa = {};
  for (const g of gastos) mapa[g.categoria] = (mapa[g.categoria] || 0) + g.valor;
  return Object.entries(mapa).sort((a, b) => b[1] - a[1]);
}

/* ============================================================
   TELAS
   ============================================================ */
function render() {
  const t = $('#mesTitulo');
  const ehHoje = mesAtual === mesDe(hojeISO());
  t.innerHTML = `${esc(nomeMes(mesAtual))}${ehHoje ? '' : '<small>toque para voltar a hoje</small>'}`;
  document.querySelectorAll('.abas button').forEach(b => b.classList.toggle('ativa', b.dataset.aba === aba));
  $('#fab').hidden = !dados.iniciado || !(aba === 'gastos' || aba === 'resumo');
  const tela = $('#tela');
  if (!dados.iniciado) { tela.innerHTML = telaBoasVindas(); return; }
  tela.innerHTML = ({ resumo: telaResumo, contas: telaContas, gastos: telaGastos, poupanca: telaPoupanca })[aba]();
}

function telaBoasVindas() {
  return `
    <div class="cartao" style="margin-top:24px;text-align:center;padding:28px 20px">
      <div style="font-size:44px;margin-bottom:6px">🏡</div>
      <h2 style="margin:0 0 8px">Bem-vinda!</h2>
      <p style="color:var(--suave);margin:0 0 22px">Aqui você controla as contas fixas, os gastos do dia a dia e a poupança da casa. Tudo fica guardado só neste celular.</p>
      <button class="btn" data-acao="restaurar">Abrir o arquivo da planilha</button>
      <button class="btn secundario" data-acao="comecar">Começar do zero</button>
    </div>`;
}

function telaResumo() {
  const rc = resumoContas(mesAtual);
  const gastos = gastosDoMes(mesAtual);
  const totalGastos = soma(gastos);
  const totalSaiu = rc.pago + totalGastos;
  const base = Math.max(totalSaiu + rc.previsto, 1);
  const cats = porCategoria(gastos).slice(0, 4);
  const ehHoje = mesAtual === mesDe(hojeISO());

  const proximas = contasDoMes(mesAtual)
    .filter(c => !pagamento(mesAtual, c.id) && c.ativa)
    .map(c => ({ c, s: situacao(c, mesAtual) }))
    .filter(x => !ehHoje || x.s.tipo === 'atrasada' || x.s.tipo === 'logo' || x.s.tipo === 'neutra')
    .slice(0, 4);

  const precisaBackup = ehHoje && (!dados.ultimoBackup || (Date.now() - dados.ultimoBackup) > 30 * 864e5);

  return `
    ${precisaBackup ? `
      <div class="alerta">
        <svg viewBox="0 0 24 24"><path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>
        <div>Faz mais de um mês sem backup. Se o celular der problema, os dados se perdem.<br>
        <button data-acao="backup">Fazer backup agora</button></div>
      </div>` : ''}

    <div class="cartao destaque">
      <div class="rotulo">Saiu este mês</div>
      <div class="valor num">${R(totalSaiu)}</div>
      <div class="barra">
        <i style="width:${(rc.pago / base) * 100}%"></i>
        <i class="b2" style="width:${(totalGastos / base) * 100}%"></i>
      </div>
      <div class="legenda">
        <span><i class="ponto"></i>Contas <b class="num">${R(rc.pago)}</b></span>
        <span><i class="ponto p2"></i>Gastos <b class="num">${R(totalGastos)}</b></span>
        ${rc.previsto ? `<span><i class="ponto p3"></i>Falta pagar <b class="num">${R(rc.previsto)}</b></span>` : ''}
      </div>
    </div>

    <div class="grade2">
      <button class="cartao" data-ir="contas" style="text-align:left">
        <div class="mini-rotulo">Contas pagas</div>
        <div class="mini-valor">${rc.nPagas} de ${rc.total}</div>
      </button>
      <button class="cartao" data-ir="poupanca" style="text-align:left">
        <div class="mini-rotulo">Guardado</div>
        <div class="mini-valor num">${R(soma(dados.caixinhas))}</div>
      </button>
    </div>

    ${proximas.length ? `
      <div class="titulo-secao">A pagar <button data-ir="contas">Ver todas</button></div>
      <div class="lista">${proximas.map(({ c, s }) => itemConta(c, s)).join('')}</div>` : ''}

    ${cats.length ? `
      <div class="titulo-secao">Onde mais gastou <button data-ir="gastos">Ver gastos</button></div>
      <div class="cartao">${blocoCategorias(cats, totalGastos)}</div>` : `
      <div class="titulo-secao">Gastos do mês</div>
      <div class="cartao vazio"><strong>Nenhum gasto ainda</strong>Toque no + para anotar o primeiro.</div>`}
  `;
}

function blocoCategorias(cats, total) {
  const maior = cats[0] ? cats[0][1] : 1;
  return cats.map(([nome, v]) => `
    <div class="cat-linha">
      <span>${esc(nome)}</span>
      <span class="num"><b>${R(v)}</b> <span style="color:var(--suave);font-size:13px">${total ? Math.round(v / total * 100) : 0}%</span></span>
      <div class="barra"><i style="width:${(v / maior) * 100}%"></i></div>
    </div>`).join('');
}

function itemConta(c, s) {
  const pg = pagamento(mesAtual, c.id);
  const valor = pg ? pg.valor : (c.valor ?? ultimoValorPago(c.id));
  return `
    <button class="item${c.ativa ? '' : ' inativo'}" data-conta="${c.id}">
      <span class="check ${s.tipo}"><svg viewBox="0 0 24 24"><path d="M5 12l5 5L19 7"/></svg></span>
      <span class="meio">
        <div class="nome">${esc(c.nome)}</div>
        <span class="etiqueta ${s.tipo}">${esc(s.texto)}</span>
      </span>
      <span class="dir">
        <div class="valor-item num" ${pg ? '' : 'style="color:var(--suave)"'}>${valor != null ? R(valor) : 'varia'}</div>
        ${pg && pg.obs ? `<div class="sub">${esc(pg.obs)}</div>` : ''}
      </span>
    </button>`;
}

function telaContas() {
  const lista = contasDoMes(mesAtual);
  const rc = resumoContas(mesAtual);
  if (!dados.contas.length) {
    return `<div class="cartao vazio" style="margin-top:12px"><strong>Nenhuma conta cadastrada</strong>Cadastre as contas fixas da casa (luz, internet, celular...).<br><br>
      <button class="btn" data-acao="nova-conta">Cadastrar conta</button></div>`;
  }
  return `
    <div class="grade2" style="margin-top:8px">
      <div class="cartao"><div class="mini-rotulo">Pago</div><div class="mini-valor num" style="color:var(--verde)">${R(rc.pago)}</div></div>
      <div class="cartao"><div class="mini-rotulo">Falta pagar</div><div class="mini-valor num">${R(rc.previsto)}</div></div>
    </div>
    <div class="titulo-secao">Toque para marcar como paga <button data-acao="gerenciar-contas">Editar</button></div>
    <div class="lista">${lista.map(c => itemConta(c, situacao(c, mesAtual))).join('')}</div>`;
}

function telaGastos() {
  const gastos = gastosDoMes(mesAtual);
  const total = soma(gastos);
  if (!gastos.length) {
    return `<div class="cartao vazio" style="margin-top:12px"><strong>Nenhum gasto em ${esc(nomeMes(mesAtual))}</strong>Toque no + verde para anotar.</div>`;
  }
  const porDia = {};
  for (const g of gastos) (porDia[g.data] ||= []).push(g);
  return `
    <div class="cartao destaque" style="margin-top:8px">
      <div class="rotulo">Gastos do mês</div>
      <div class="valor num" style="margin-bottom:4px">${R(total)}</div>
      ${blocoCategorias(porCategoria(gastos), total)}
    </div>
    ${Object.entries(porDia).map(([dia, lista]) => `
      <div class="dia-cab"><span>${esc(diaSemana(dia))}</span><span class="num">${R(soma(lista))}</span></div>
      <div class="lista">${lista.map(g => `
        <button class="item" data-gasto="${g.id}">
          <span class="meio"><div class="nome">${esc(g.categoria)}</div>${g.obs ? `<div class="sub">${esc(g.obs)}</div>` : ''}</span>
          <span class="dir valor-item num">${R(g.valor)}</span>
        </button>`).join('')}
      </div>`).join('')}`;
}

function telaPoupanca() {
  const totalCx = soma(dados.caixinhas);
  const totalSaldos = soma(dados.saldos);
  return `
    <div class="cartao destaque" style="margin-top:8px">
      <div class="rotulo">Total guardado</div>
      <div class="valor num" style="margin-bottom:0">${R(totalCx)}</div>
    </div>
    <div class="titulo-secao">Caixinhas <button data-acao="nova-caixinha">+ Nova</button></div>
    ${dados.caixinhas.length ? `<div class="lista">${dados.caixinhas.map(c => `
      <button class="item" data-caixinha="${c.id}">
        <span class="meio"><div class="nome">${esc(c.nome)}</div>${c.obs ? `<div class="sub">${esc(c.obs)}</div>` : ''}</span>
        <span class="dir valor-item num">${R(c.valor)}</span>
      </button>`).join('')}</div>` : `<div class="cartao vazio">Separe o dinheiro guardado em caixinhas: reserva, manutenção, viagem...</div>`}

    <div class="titulo-secao">Saldo nas contas do banco <button data-acao="novo-saldo">+ Banco</button></div>
    ${dados.saldos.length ? `<div class="lista">${dados.saldos.map(s => `
      <button class="item" data-saldo="${s.id}">
        <span class="meio"><div class="nome">${esc(s.banco)}</div><div class="sub">${s.data ? `Atualizado em ${dataCurta(s.data)}/${s.data.slice(2, 4)}` : ''}</div></span>
        <span class="dir valor-item num">${R(s.valor)}</span>
      </button>`).join('')}
      <div class="item" style="min-height:0"><span class="meio sub">Soma dos bancos</span><span class="dir valor-item num">${R(totalSaldos)}</span></div>
    </div>` : `<div class="cartao vazio">Anote quanto tem em cada banco para acompanhar.</div>`}`;
}

/* ============================================================
   FOLHA DE BAIXO (formulários)
   ============================================================ */
function abrirFolha(html, aoMontar) {
  const f = $('#sheet');
  f.innerHTML = html;
  f.hidden = false;
  $('#sheetFundo').hidden = false;
  f.scrollTop = 0;
  if (aoMontar) aoMontar(f);
}
function fecharFolha() {
  $('#sheet').hidden = true;
  $('#sheetFundo').hidden = true;
  $('#sheet').innerHTML = '';
}
function avisar(txt) {
  const a = $('#aviso');
  a.textContent = txt;
  a.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => { a.hidden = true; }, 2200);
}
function focar(sel) {
  const el = $('#sheet').querySelector(sel);
  if (el) { el.focus(); if (el.select) el.select(); }
}

/* ----- Gasto ----- */
function formGasto(g) {
  const dataPadrao = mesAtual === mesDe(hojeISO()) ? hojeISO() : `${mesAtual}-01`;
  const catAtual = g ? g.categoria : null;
  abrirFolha(`
    <h2>${g ? 'Editar gasto' : 'Novo gasto'}</h2>
    <form id="f">
      <div class="campo"><label>Valor (R$)</label>
        <input class="grande num" name="valor" inputmode="decimal" placeholder="0,00" value="${g ? valorParaCampo(g.valor) : ''}" autocomplete="off"></div>
      <div class="campo"><label>Categoria</label>
        <div class="chips">${dados.categorias.map(c => `
          <label><input type="radio" name="categoria" value="${esc(c)}" ${c === catAtual ? 'checked' : ''}><span>${esc(c)}</span></label>`).join('')}
        </div></div>
      <div class="campo-linha">
        <div class="campo"><label>Data</label><input type="date" name="data" value="${g ? g.data : dataPadrao}"></div>
        <div class="campo"><label>Observação</label><input name="obs" placeholder="opcional" value="${esc(g ? g.obs : '')}"></div>
      </div>
      <button class="btn" type="submit">Salvar</button>
      ${g ? '<button class="btn perigo" type="button" data-acao="excluir">Excluir gasto</button>' : '<button class="btn secundario" type="button" data-acao="fechar">Cancelar</button>'}
    </form>`, f => {
    f.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const valor = lerValor(fd.get('valor'));
      const categoria = fd.get('categoria');
      const data = fd.get('data');
      if (!valor || valor <= 0) return avisar('Digite o valor');
      if (!categoria) return avisar('Escolha a categoria');
      if (!data) return avisar('Escolha a data');
      if (g) Object.assign(g, { valor, categoria, data, obs: fd.get('obs').trim() });
      else dados.gastos.push({ id: novoId(), valor, categoria, data, obs: fd.get('obs').trim(), criado: Date.now() });
      salvar(); fecharFolha();
      mesAtual = mesDe(data);
      render(); avisar(g ? 'Gasto atualizado' : 'Gasto anotado');
    };
    const ex = f.querySelector('[data-acao="excluir"]');
    if (ex) ex.onclick = () => {
      if (!confirm('Excluir este gasto?')) return;
      dados.gastos = dados.gastos.filter(x => x.id !== g.id);
      salvar(); fecharFolha(); render(); avisar('Gasto excluído');
    };
    if (!g) focar('[name="valor"]');
  });
}

/* ----- Pagar conta ----- */
function formPagamento(conta) {
  const pg = pagamento(mesAtual, conta.id);
  const sugestao = pg ? pg.valor : (conta.valor ?? ultimoValorPago(conta.id));
  const dataPadrao = mesAtual === mesDe(hojeISO()) ? hojeISO() : `${mesAtual}-${String(Math.min(conta.venc || 1, diasNoMes(mesAtual))).padStart(2, '0')}`;
  abrirFolha(`
    <h2>${esc(conta.nome)}</h2>
    <p class="ajuda">${conta.venc ? `Vence todo dia ${conta.venc}` : 'Sem dia fixo'}${conta.obs ? ` · ${esc(conta.obs)}` : ''}</p>
    <form id="f">
      <div class="campo"><label>Valor pago (R$)</label>
        <input class="grande num" name="valor" inputmode="decimal" placeholder="0,00" value="${valorParaCampo(sugestao)}" autocomplete="off"></div>
      <div class="campo-linha">
        <div class="campo"><label>Pago em</label><input type="date" name="data" value="${pg && pg.data ? pg.data : dataPadrao}"></div>
        <div class="campo"><label>Banco / obs.</label><input name="obs" placeholder="ex.: Nubank" value="${esc(pg ? pg.obs : '')}"></div>
      </div>
      <button class="btn" type="submit">${pg ? 'Salvar' : 'Marcar como paga'}</button>
      ${pg ? '<button class="btn perigo" type="button" data-acao="desmarcar">Desmarcar (não foi paga)</button>' : '<button class="btn secundario" type="button" data-acao="fechar">Cancelar</button>'}
    </form>`, f => {
    f.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const valor = lerValor(fd.get('valor'));
      if (valor == null || valor < 0) return avisar('Digite o valor pago');
      (dados.pagamentos[mesAtual] ||= {})[conta.id] = { valor, data: fd.get('data') || null, obs: fd.get('obs').trim() };
      salvar(); fecharFolha(); render(); avisar(`${conta.nome}: paga ✓`);
    };
    const d = f.querySelector('[data-acao="desmarcar"]');
    if (d) d.onclick = () => {
      delete dados.pagamentos[mesAtual][conta.id];
      salvar(); fecharFolha(); render(); avisar('Desmarcada');
    };
  });
}

/* ----- Cadastro de contas ----- */
function gerenciarContas() {
  const lista = [...dados.contas].sort((a, b) => (b.ativa - a.ativa) || (a.venc ?? 99) - (b.venc ?? 99));
  abrirFolha(`
    <h2>Contas fixas</h2>
    <p class="ajuda">Toque numa conta para mudar valor, vencimento ou desativar.</p>
    <div class="lista" style="box-shadow:none;border:1px solid var(--linha)">
      ${lista.map(c => `
        <button class="item${c.ativa ? '' : ' inativo'}" data-editar-conta="${c.id}">
          <span class="meio"><div class="nome">${esc(c.nome)}</div>
          <div class="sub">${c.venc ? `Dia ${c.venc}` : 'Sem dia'}${c.ativa ? '' : ' · desativada'}${c.obs ? ` · ${esc(c.obs)}` : ''}</div></span>
          <span class="dir valor-item num">${c.valor != null ? R(c.valor) : 'varia'}</span>
        </button>`).join('')}
    </div>
    <button class="btn" data-acao="nova-conta">+ Nova conta</button>
    <button class="btn secundario" data-acao="fechar">Fechar</button>`);
}

function formConta(c) {
  abrirFolha(`
    <h2>${c ? 'Editar conta' : 'Nova conta fixa'}</h2>
    <form id="f">
      <div class="campo"><label>Nome</label><input name="nome" placeholder="ex.: Luz" value="${esc(c ? c.nome : '')}" autocomplete="off"></div>
      <div class="campo-linha">
        <div class="campo"><label>Valor (vazio = varia)</label><input name="valor" inputmode="decimal" placeholder="varia" value="${c ? valorParaCampo(c.valor) : ''}"></div>
        <div class="campo"><label>Dia do vencimento</label><input name="venc" inputmode="numeric" placeholder="ex.: 10" value="${c && c.venc ? c.venc : ''}"></div>
      </div>
      <div class="campo"><label>Observação</label><input name="obs" placeholder="ex.: parcela 9 de 12" value="${esc(c ? c.obs : '')}"></div>
      <label class="interruptor">Conta ativa (aparece todo mês)<input type="checkbox" name="ativa" ${!c || c.ativa ? 'checked' : ''}></label>
      <button class="btn" type="submit">Salvar</button>
      ${c ? '<button class="btn perigo" type="button" data-acao="excluir">Excluir conta</button>' : ''}
      <button class="btn secundario" type="button" data-acao="voltar-contas">Voltar</button>
    </form>`, f => {
    f.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const nome = fd.get('nome').trim();
      if (!nome) return avisar('Digite o nome');
      const venc = parseInt(fd.get('venc'), 10);
      if (fd.get('venc') && !(venc >= 1 && venc <= 31)) return avisar('Dia deve ser de 1 a 31');
      const campos = { nome, valor: lerValor(fd.get('valor')), venc: venc || null, obs: fd.get('obs').trim(), ativa: fd.get('ativa') === 'on' };
      if (c) Object.assign(c, campos); else dados.contas.push({ id: novoId(), ...campos });
      salvar(); render(); gerenciarContas(); avisar('Conta salva');
    };
    const ex = f.querySelector('[data-acao="excluir"]');
    if (ex) ex.onclick = () => {
      if (!confirm(`Excluir "${c.nome}" e todo o histórico de pagamentos dela?\n\nSe só parou de pagar, prefira desligar "Conta ativa".`)) return;
      dados.contas = dados.contas.filter(x => x.id !== c.id);
      for (const m of Object.keys(dados.pagamentos)) delete dados.pagamentos[m][c.id];
      salvar(); render(); gerenciarContas(); avisar('Conta excluída');
    };
    if (!c) focar('[name="nome"]');
  });
}

/* ----- Caixinhas e saldos ----- */
function formCaixinha(c) {
  abrirFolha(`
    <h2>${c ? 'Editar caixinha' : 'Nova caixinha'}</h2>
    <form id="f">
      <div class="campo"><label>Nome</label><input name="nome" placeholder="ex.: Reserva" value="${esc(c ? c.nome : '')}"></div>
      <div class="campo"><label>Valor guardado (R$)</label><input class="grande num" name="valor" inputmode="decimal" placeholder="0,00" value="${c ? valorParaCampo(c.valor) : ''}"></div>
      <div class="campo"><label>Observação</label><input name="obs" placeholder="opcional" value="${esc(c ? c.obs : '')}"></div>
      <button class="btn" type="submit">Salvar</button>
      ${c ? '<button class="btn perigo" type="button" data-acao="excluir">Excluir caixinha</button>' : '<button class="btn secundario" type="button" data-acao="fechar">Cancelar</button>'}
    </form>`, f => {
    f.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const nome = fd.get('nome').trim();
      const valor = lerValor(fd.get('valor')) ?? 0;
      if (!nome) return avisar('Digite o nome');
      if (c) Object.assign(c, { nome, valor, obs: fd.get('obs').trim() });
      else dados.caixinhas.push({ id: novoId(), nome, valor, obs: fd.get('obs').trim() });
      salvar(); fecharFolha(); render(); avisar('Salvo');
    };
    const ex = f.querySelector('[data-acao="excluir"]');
    if (ex) ex.onclick = () => {
      if (!confirm(`Excluir a caixinha "${c.nome}"?`)) return;
      dados.caixinhas = dados.caixinhas.filter(x => x.id !== c.id);
      salvar(); fecharFolha(); render();
    };
    if (c) focar('[name="valor"]'); else focar('[name="nome"]');
  });
}

function formSaldo(s) {
  abrirFolha(`
    <h2>${s ? esc(s.banco) : 'Novo banco'}</h2>
    <form id="f">
      <div class="campo"><label>Banco</label><input name="banco" placeholder="ex.: Nubank" value="${esc(s ? s.banco : '')}"></div>
      <div class="campo"><label>Saldo hoje (R$)</label><input class="grande num" name="valor" inputmode="decimal" placeholder="0,00" value="${s ? valorParaCampo(s.valor) : ''}"></div>
      <button class="btn" type="submit">Salvar</button>
      ${s ? '<button class="btn perigo" type="button" data-acao="excluir">Excluir banco</button>' : '<button class="btn secundario" type="button" data-acao="fechar">Cancelar</button>'}
    </form>`, f => {
    f.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const banco = fd.get('banco').trim();
      const valor = lerValor(fd.get('valor')) ?? 0;
      if (!banco) return avisar('Digite o banco');
      if (s) Object.assign(s, { banco, valor, data: hojeISO() });
      else dados.saldos.push({ id: novoId(), banco, valor, data: hojeISO() });
      salvar(); fecharFolha(); render(); avisar('Saldo atualizado');
    };
    const ex = f.querySelector('[data-acao="excluir"]');
    if (ex) ex.onclick = () => {
      if (!confirm(`Excluir "${s.banco}"?`)) return;
      dados.saldos = dados.saldos.filter(x => x.id !== s.id);
      salvar(); fecharFolha(); render();
    };
    if (s) focar('[name="valor"]'); else focar('[name="banco"]');
  });
}

/* ----- Ajustes ----- */
function ajustes() {
  const ult = dados.ultimoBackup ? new Date(dados.ultimoBackup).toLocaleDateString('pt-BR') : 'nunca';
  abrirFolha(`
    <h2>Ajustes</h2>
    <div class="lista" style="box-shadow:none;border:1px solid var(--linha)">
      <button class="btn-linha" data-acao="lembretes">
        <svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/></svg>
        <span>Lembretes de vencimento<small>Coloca as contas no Calendário do iPhone, com aviso</small></span></button>
      <button class="btn-linha" data-acao="gerenciar-contas">
        <svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8"/></svg>
        <span>Contas fixas<small>Valores, vencimentos, ativar/desativar</small></span></button>
      <button class="btn-linha" data-acao="categorias">
        <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
        <span>Categorias de gasto</span></button>
    </div>
    <div class="titulo-secao" style="margin-top:8px">Segurança dos dados</div>
    <div class="lista" style="box-shadow:none;border:1px solid var(--linha)">
      <button class="btn-linha" data-acao="backup">
        <svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>
        <span>Fazer backup<small>Último: ${esc(ult)} · salve em Arquivos ou mande no WhatsApp</small></span></button>
      <button class="btn-linha" data-acao="restaurar">
        <svg viewBox="0 0 24 24"><path d="M12 21V9M7 14l5-5 5 5M5 3h14"/></svg>
        <span>Restaurar backup<small>Substitui os dados atuais pelos do arquivo</small></span></button>
      <button class="btn-linha" data-acao="excel">
        <svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>
        <span>Exportar para Excel<small>Planilha com todos os lançamentos</small></span></button>
    </div>
    <button class="btn secundario" data-acao="fechar">Fechar</button>`);
}

function gerenciarCategorias() {
  abrirFolha(`
    <h2>Categorias</h2>
    <div style="margin-bottom:14px">${dados.categorias.map((c, i) => `
      <div class="linha-edit"><span>${esc(c)}</span><button data-remover-cat="${i}">Remover</button></div>`).join('')}
    </div>
    <form id="f">
      <div class="campo"><label>Nova categoria</label><input name="nome" placeholder="ex.: Escola" autocomplete="off"></div>
      <button class="btn" type="submit">Adicionar</button>
      <button class="btn secundario" type="button" data-acao="fechar">Fechar</button>
    </form>`, f => {
    f.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const nome = new FormData(e.target).get('nome').trim();
      if (!nome) return;
      if (dados.categorias.some(c => c.toLowerCase() === nome.toLowerCase())) return avisar('Já existe');
      dados.categorias.push(nome); salvar(); gerenciarCategorias(); avisar('Categoria criada');
    };
  });
}

/* ============================================================
   ARQUIVOS: backup, restaurar, Excel, calendário
   ============================================================ */
async function entregarArquivo(nome, conteudo, tipo) {
  const blob = new Blob([conteudo], { type: tipo });
  const arquivo = new File([blob], nome, { type: tipo });
  // No iPhone, "compartilhar" abre o menu com Salvar em Arquivos, WhatsApp, AirDrop...
  if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo], title: nome }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

async function fazerBackup() {
  const conteudo = JSON.stringify({ ...dados, app: 'contas-casa', exportadoEm: new Date().toISOString() }, null, 1);
  const ok = await entregarArquivo(`contas-casa-backup-${hojeISO()}.json`, conteudo, 'application/json');
  if (ok) { dados.ultimoBackup = Date.now(); salvar(); render(); avisar('Backup gerado'); }
}

function restaurar(arquivo) {
  const leitor = new FileReader();
  leitor.onload = () => {
    try {
      const novo = JSON.parse(leitor.result);
      if (novo.app !== 'contas-casa' || !Array.isArray(novo.contas) || !Array.isArray(novo.gastos)) throw new Error('formato');
      const temDados = dados.contas.length || dados.gastos.length;
      const resumo = `${novo.contas.length} contas, ${novo.gastos.length} gastos e ${(novo.caixinhas || []).length} caixinhas.`;
      if (temDados && !confirm(`O arquivo tem ${resumo}\n\nIsso SUBSTITUI tudo o que está no app agora. Continuar?`)) return;
      delete novo.app; delete novo.exportadoEm;
      // O arquivo restaurado já é uma cópia de segurança destes dados
      dados = Object.assign(estadoVazio(), novo, { iniciado: true, ultimoBackup: Date.now() });
      salvar(); fecharFolha(); render();
      avisar('Dados restaurados');
    } catch (e) {
      alert('Esse arquivo não é um backup do Contas da Casa.');
    }
  };
  leitor.readAsText(arquivo);
}

function exportarExcel() {
  const num = v => (v == null ? '' : String(v.toFixed(2)).replace('.', ','));
  const cel = s => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const dataBR = iso => (iso ? iso.split('-').reverse().join('/') : '');
  const linhas = [['Tipo', 'Mês', 'Data', 'Descrição', 'Valor', 'Observação']];
  const nomeConta = Object.fromEntries(dados.contas.map(c => [c.id, c.nome]));
  for (const mes of Object.keys(dados.pagamentos).sort()) {
    for (const [id, pg] of Object.entries(dados.pagamentos[mes])) {
      linhas.push(['Conta fixa', mes.split('-').reverse().join('/'), dataBR(pg.data), nomeConta[id] || '(conta excluída)', num(pg.valor), pg.obs]);
    }
  }
  for (const g of [...dados.gastos].sort((a, b) => a.data.localeCompare(b.data))) {
    linhas.push(['Gasto', mesDe(g.data).split('-').reverse().join('/'), dataBR(g.data), g.categoria, num(g.valor), g.obs]);
  }
  for (const c of dados.caixinhas) linhas.push(['Caixinha', '', '', c.nome, num(c.valor), c.obs]);
  for (const s of dados.saldos) linhas.push(['Saldo banco', '', dataBR(s.data), s.banco, num(s.valor), '']);
  // Excel brasileiro: separador ";" e BOM para os acentos aparecerem certos
  const csv = '﻿' + linhas.map(l => l.map(cel).join(';')).join('\r\n');
  entregarArquivo(`contas-casa-${hojeISO()}.csv`, csv, 'text/csv');
}

function gerarLembretes() {
  const ativas = dados.contas.filter(c => c.ativa && c.venc);
  if (!ativas.length) return avisar('Nenhuma conta ativa com dia de vencimento');
  const txt = s => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const carimbo = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const hoje = hojeISO();
  const linhas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Contas da Casa//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Contas da Casa'];
  for (const c of ativas) {
    // Dias 29-31 viram "último dia do mês", para não pular fevereiro
    const regraDia = c.venc > 28 ? -1 : c.venc;
    let mes = mesDe(hoje);
    let dia = c.venc > 28 ? diasNoMes(mes) : c.venc;
    if (`${mes}-${String(dia).padStart(2, '0')}` < hoje) { mes = somaMes(mes, 1); dia = c.venc > 28 ? diasNoMes(mes) : c.venc; }
    const inicio = `${mes.replace('-', '')}${String(dia).padStart(2, '0')}`;
    const valor = c.valor != null ? ` (${R(c.valor)})` : '';
    linhas.push(
      'BEGIN:VEVENT',
      `UID:conta-${c.id}@contas-casa`,
      `DTSTAMP:${carimbo}`,
      `DTSTART;VALUE=DATE:${inicio}`,
      `RRULE:FREQ=MONTHLY;BYMONTHDAY=${regraDia}`,
      `SUMMARY:${txt(`💸 Vence: ${c.nome}${valor}`)}`,
      `DESCRIPTION:${txt('Abra o app Contas e marque como paga.')}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(`Amanhã vence: ${c.nome}`)}`, 'TRIGGER:-PT15H', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(`Hoje vence: ${c.nome}`)}`, 'TRIGGER:PT9H', 'END:VALARM',
      'END:VEVENT'
    );
  }
  linhas.push('END:VCALENDAR');
  entregarArquivo('lembretes-contas.ics', linhas.join('\r\n'), 'text/calendar');
}

/* ============================================================
   EVENTOS
   ============================================================ */
document.addEventListener('click', e => {
  const el = e.target.closest('button');
  if (!el) return;
  const ds = el.dataset;

  if (ds.aba) { aba = ds.aba; render(); window.scrollTo(0, 0); return; }
  if (ds.ir) { aba = ds.ir; render(); window.scrollTo(0, 0); return; }
  if (ds.conta) return formPagamento(dados.contas.find(c => c.id === ds.conta));
  if (ds.gasto) return formGasto(dados.gastos.find(g => g.id === ds.gasto));
  if (ds.caixinha) return formCaixinha(dados.caixinhas.find(c => c.id === ds.caixinha));
  if (ds.saldo) return formSaldo(dados.saldos.find(s => s.id === ds.saldo));
  if (ds.editarConta) return formConta(dados.contas.find(c => c.id === ds.editarConta));
  if (ds.removerCat != null) {
    const i = Number(ds.removerCat);
    if (confirm(`Remover a categoria "${dados.categorias[i]}"? Os gastos já anotados continuam.`)) {
      dados.categorias.splice(i, 1); salvar(); gerenciarCategorias();
    }
    return;
  }

  switch (ds.acao) {
    case 'fechar': return fecharFolha();
    case 'comecar': dados.iniciado = true; salvar(); render(); return;
    case 'restaurar': $('#arquivoBackup').value = ''; $('#arquivoBackup').click(); return;
    case 'backup': return fazerBackup();
    case 'excel': return exportarExcel();
    case 'lembretes': return gerarLembretes();
    case 'nova-conta': return formConta(null);
    case 'gerenciar-contas': case 'voltar-contas': return gerenciarContas();
    case 'categorias': return gerenciarCategorias();
    case 'nova-caixinha': return formCaixinha(null);
    case 'novo-saldo': return formSaldo(null);
  }
});

$('#fab').onclick = () => (dados.iniciado ? formGasto(null) : null);
$('#btnAjustes').onclick = ajustes;
$('#sheetFundo').onclick = fecharFolha;
$('#mesAnt').onclick = () => { mesAtual = somaMes(mesAtual, -1); render(); };
$('#mesProx').onclick = () => { mesAtual = somaMes(mesAtual, 1); render(); };
$('#mesTitulo').onclick = () => { mesAtual = mesDe(hojeISO()); render(); };
$('#arquivoBackup').onchange = e => { const f = e.target.files[0]; if (f) restaurar(f); };

// Volta a mostrar o mês certo quando o app fica aberto de um dia para o outro
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

// Pede ao iPhone para não apagar os dados do app por falta de espaço
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
// Funciona sem internet depois da primeira abertura
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

render();
