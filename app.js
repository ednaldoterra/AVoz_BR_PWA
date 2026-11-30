/*
 * Projeto: AVoz_BR_PWA - Agendador de Links
 * Desenvolvido por: Ednaldo Terra
 * Todos os direitos reservados.
 */

// Elementos da Interface
var relogioEl = document.getElementById('relogio');
var dataAtualEl = document.getElementById('data-atual');
var btnAtivar = document.getElementById('btn-ativar');
var statusSistemaEl = document.getElementById('status-sistema');

var indicadorNoAr = document.getElementById('indicador-no-ar');
var programaAtualEl = document.getElementById('programa-atual');
var urlAtualEl = document.getElementById('url-atual');
var timerRestanteEl = document.getElementById('timer-restante');
var statusConexaoEl = document.getElementById('status-conexao');

var audioPlayer = document.getElementById('audio-player');
var volumeSlider = document.getElementById('volume');
var volumeValorEl = document.getElementById('volume-valor');
var btnParar = document.getElementById('btn-parar');

var formAgendamento = document.getElementById('form-agendamento');
var listaAgendamentosEl = document.getElementById('lista-agendamentos');
var totalAgendamentosEl = document.getElementById('total-agendamentos');

// Estado do Sistema
var sistemaAtivado = false;
var agendamentos = JSON.parse(localStorage.getItem('pwa_agendamentos_links')) || [];
var tocandoAtualmente = null;
var modoManual = false;
var timerReconexao = null;
var tentativasReconexao = 0;

var nomesDias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// 1. REGISTRO DO SERVICE WORKER (PWA)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js?v=5').then(function (reg) {
      reg.update();
    }).catch(function (err) {
      console.log('Aviso Service Worker:', err);
    });
  });
}

// 2. DESTRAVAMENTO DE ÁUDIO (AUTOPLAY)
if (btnAtivar) {
  btnAtivar.addEventListener('click', function () {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      var ctx = new AudioCtx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(0);
      osc.stop(0.1);
    } catch (e) {
      console.log('AudioContext fallback');
    }

    sistemaAtivado = true;
    btnAtivar.textContent = '✅ SISTEMA DE ÁUDIO ATIVO';
    btnAtivar.classList.add('active');
    statusSistemaEl.textContent = 'PRONTO PARA PLAY AUTOMÁTICO';
    statusSistemaEl.className = 'sys-badge on';
  });
}

// 3. CONTROLE DE VOLUME E PARADA MANUAL
if (volumeSlider) {
  volumeSlider.addEventListener('input', function () {
    audioPlayer.volume = volumeSlider.value;
    volumeValorEl.textContent = Math.round(volumeSlider.value * 100) + '%';
  });
}

if (btnParar) {
  btnParar.addEventListener('click', function () {
    pararReproducao(true);
  });
}

// 4. FUNÇÕES DE REPRODUÇÃO E RECONEXÃO CAUTELOSA
function iniciarStream(item, isManual) {
  if (tocandoAtualmente && tocandoAtualmente.id === item.id && !audioPlayer.paused) {
    return;
  }

  limparWatchdog();
  tentativasReconexao = 0;
  tocandoAtualmente = item;
  modoManual = Boolean(isManual);

  if (programaAtualEl) {
    programaAtualEl.textContent = item.nome + (modoManual ? ' (Teste Manual)' : '');
  }
  if (urlAtualEl) {
    urlAtualEl.textContent = item.url;
  }
  if (btnParar) {
    btnParar.disabled = false;
  }

  atualizarTimerRestante(tocandoAtualmente);
  conectarAudio(item.url, false);
}

function conectarAudio(urlOriginal, forcarNovaTentativa) {
  atualizarStatusConexao(
    forcarNovaTentativa ? 'RECONECTANDO AO STREAM...' : 'CONECTANDO AO STREAM...',
    'reconnecting'
  );

  var urlFinal = urlOriginal;
  if (forcarNovaTentativa) {
    var separador = urlOriginal.indexOf('?') !== -1 ? '&' : '?';
    urlFinal = urlOriginal + separador + 't=' + Date.now();
  }

  audioPlayer.src = urlFinal;
  audioPlayer.load();

  var playPromise = audioPlayer.play();
  if (playPromise !== undefined) {
    playPromise
      .then(function () {
        tentativasReconexao = 0;
        if (indicadorNoAr) indicadorNoAr.classList.add('playing');
        atualizarStatusConexao('NO AR (SINAL ESTÁVEL)', 'ok');
      })
      .catch(function (erro) {
        console.warn('Falha ao iniciar play:', erro);
        if (indicadorNoAr) indicadorNoAr.classList.remove('playing');
        atualizarStatusConexao('AGUARDANDO SINAL DO STREAM', 'error');
        agendarReconexao();
      });
  }
}

function agendarReconexao() {
  if (!tocandoAtualmente) return;
  if (timerReconexao) return;

  tentativasReconexao += 1;
  // Espera mais longa e progressiva: 12s, 20s, depois 30s no máximo
  var esperaMs = tentativasReconexao === 1 ? 12000 : (tentativasReconexao === 2 ? 20000 : 30000);
  var segundos = Math.round(esperaMs / 1000);

  atualizarStatusConexao('INSTÁVEL - NOVA TENTATIVA EM ' + segundos + 's...', 'reconnecting');
  if (indicadorNoAr) indicadorNoAr.classList.remove('playing');

  timerReconexao = setTimeout(function () {
    timerReconexao = null;
    if (tocandoAtualmente) {
      conectarAudio(tocandoAtualmente.url, true);
    }
  }, esperaMs);
}

function limparWatchdog() {
  if (timerReconexao) {
    clearTimeout(timerReconexao);
    timerReconexao = null;
  }
}

function pararReproducao(foiManual) {
  limparWatchdog();
  tentativasReconexao = 0;
  audioPlayer.pause();
  audioPlayer.removeAttribute('src');
  audioPlayer.load();

  if (indicadorNoAr) indicadorNoAr.classList.remove('playing');
  if (btnParar) btnParar.disabled = true;
  atualizarStatusConexao('EM ESPERA', 'idle');

  if (foiManual && tocandoAtualmente) {
    tocandoAtualmente.ignorarHoje = new Date().toDateString();
  }

  tocandoAtualmente = null;
  modoManual = false;
  if (programaAtualEl) {
    programaAtualEl.textContent = 'Nenhum agendamento ativo no momento';
  }
  if (urlAtualEl) {
    urlAtualEl.textContent = 'Aguardando horário programado...';
  }
  atualizarTimerRestante(null);
}

function atualizarStatusConexao(texto, classe) {
  if (!statusConexaoEl) return;
  statusConexaoEl.textContent = texto;
  statusConexaoEl.className = 'conn-badge ' + classe;
}

function atualizarTimerRestante(itemAtivo) {
  if (!timerRestanteEl) return;

  if (!itemAtivo || !itemAtivo.fim) {
    timerRestanteEl.textContent = 'Tempo restante: --:--:--';
    timerRestanteEl.classList.remove('ativo', 'alerta-fim');
    return;
  }

  var agora = new Date();
  var partesFim = itemAtivo.fim.split(':').map(function (n) {
    return parseInt(n, 10);
  });
  var hFim = partesFim[0] || 0;
  var mFim = partesFim[1] || 0;
  var sFim = partesFim[2] || 0;

  var dataFim = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), hFim, mFim, sFim, 0);

  // Suporte caso o horário de término passe da meia-noite (ex.: 23:00 às 01:00)
  if (itemAtivo.inicio && dataFim <= agora && itemAtivo.inicio > itemAtivo.fim) {
    dataFim.setDate(dataFim.getDate() + 1);
  }

  var diffMs = dataFim.getTime() - agora.getTime();
  if (diffMs <= 0) {
    timerRestanteEl.textContent = 'Tempo restante: 00:00:00';
    timerRestanteEl.classList.remove('ativo', 'alerta-fim');
    return;
  }

  var totalSeg = Math.floor(diffMs / 1000);
  var horas = String(Math.floor(totalSeg / 3600)).padStart(2, '0');
  var minutos = String(Math.floor((totalSeg % 3600) / 60)).padStart(2, '0');
  var segundos = String(totalSeg % 60).padStart(2, '0');

  timerRestanteEl.textContent = 'Tempo restante: ' + horas + ':' + minutos + ':' + segundos;
  timerRestanteEl.classList.add('ativo');

  if (totalSeg <= 120) {
    timerRestanteEl.classList.add('alerta-fim');
  } else {
    timerRestanteEl.classList.remove('alerta-fim');
  }
}

if (audioPlayer) {
  audioPlayer.addEventListener('playing', function () {
    limparWatchdog();
    tentativasReconexao = 0;
    if (indicadorNoAr) indicadorNoAr.classList.add('playing');
    atualizarStatusConexao('NO AR (SINAL ESTÁVEL)', 'ok');
  });

  audioPlayer.addEventListener('waiting', function () {
    // Apenas avisa que está bufferizando, sem derrubar o stream
    if (tocandoAtualmente && !audioPlayer.paused) {
      atualizarStatusConexao('BUFFERIZANDO...', 'reconnecting');
    }
  });

  audioPlayer.addEventListener('error', function () {
    if (tocandoAtualmente) agendarReconexao();
  });

  audioPlayer.addEventListener('ended', function () {
    if (tocandoAtualmente) agendarReconexao();
  });
}

// 5. RELÓGIO E VERIFICADOR DE HORÁRIOS (RODA A CADA 1 SEGUNDO)
function atualizarRelogioEAgendamentos() {
  var agora = new Date();
  var horas = String(agora.getHours()).padStart(2, '0');
  var minutos = String(agora.getMinutes()).padStart(2, '0');
  var segundos = String(agora.getSeconds()).padStart(2, '0');
  var horaAtualStr = horas + ':' + minutos + ':' + segundos;

  if (relogioEl) {
    relogioEl.textContent = horaAtualStr;
  }

  if (dataAtualEl) {
    var opcoesData = { weekday: 'long', day: 'numeric', month: 'long' };
    dataAtualEl.textContent = agora.toLocaleDateString('pt-BR', opcoesData);
  }

  if (modoManual) {
    atualizarTimerRestante(tocandoAtualmente);
    return;
  }

  var diaSemanaHoje = agora.getDay();
  var dataHojeStr = agora.toDateString();
  var agendamentoEncontrado = null;

  for (var i = 0; i < agendamentos.length; i++) {
    var ag = agendamentos[i];
    var diaValido = ag.dias.indexOf(diaSemanaHoje) !== -1;

    var inicio = ag.inicio.length === 5 ? ag.inicio + ':00' : ag.inicio;
    var fim = ag.fim.length === 5 ? ag.fim + ':00' : ag.fim;

    if (diaValido && horaAtualStr >= inicio && horaAtualStr < fim) {
      if (ag.ignorarHoje !== dataHojeStr) {
        agendamentoEncontrado = ag;
        break;
      }
    }
  }

  if (agendamentoEncontrado) {
    if (!tocandoAtualmente || tocandoAtualmente.id !== agendamentoEncontrado.id) {
      iniciarStream(agendamentoEncontrado, false);
    } else if (audioPlayer && audioPlayer.paused && !timerReconexao) {
      agendarReconexao();
    }
    atualizarTimerRestante(agendamentoEncontrado);
  } else {
    if (tocandoAtualmente && !modoManual) {
      pararReproducao(false);
    } else {
      atualizarTimerRestante(null);
    }
  }
}

setInterval(atualizarRelogioEAgendamentos, 1000);

// 6. CADASTRO E LISTAGEM DE AGENDAMENTOS
if (formAgendamento) {
  formAgendamento.addEventListener('submit', function (e) {
    e.preventDefault();

    var nome = document.getElementById('nome').value.trim();
    var url = document.getElementById('url').value.trim();
    var inicio = document.getElementById('hora-inicio').value;
    var fim = document.getElementById('hora-fim').value;

    var checkboxes = document.querySelectorAll('.days-checkboxes input:checked');
    var diasSelecionados = [];
    for (var i = 0; i < checkboxes.length; i++) {
      diasSelecionados.push(parseInt(checkboxes[i].value, 10));
    }

    if (diasSelecionados.length === 0) {
      alert('Selecione pelo menos um dia da semana!');
      return;
    }

    var novoAgendamento = {
      id: Date.now(),
      nome: nome,
      url: url,
      inicio: inicio,
      fim: fim,
      dias: diasSelecionados
    };

    agendamentos.push(novoAgendamento);
    salvarERenderizar();
    formAgendamento.reset();

    var todosCheck = document.querySelectorAll('.days-checkboxes input');
    for (var j = 0; j < todosCheck.length; j++) {
      var val = parseInt(todosCheck[j].value, 10);
      todosCheck[j].checked = (val >= 1 && val <= 5);
    }
  });
}

function salvarERenderizar() {
  localStorage.setItem('pwa_agendamentos_links', JSON.stringify(agendamentos));
  renderizarTabela();
}

function renderizarTabela() {
  if (!listaAgendamentosEl || !totalAgendamentosEl) return;

  listaAgendamentosEl.innerHTML = '';
  totalAgendamentosEl.textContent = agendamentos.length + (agendamentos.length === 1 ? ' item' : ' itens');

  if (agendamentos.length === 0) {
    listaAgendamentosEl.innerHTML = '<tr><td colspan="4" style="text-align:center; color:#8892b0;">Nenhum agendamento cadastrado ainda.</td></tr>';
    return;
  }

  for (var i = 0; i < agendamentos.length; i++) {
    var ag = agendamentos[i];
    var diasTexto = ag.dias.map(function (d) { return nomesDias[d]; }).join(', ');

    var tr = document.createElement('tr');
    tr.innerHTML =
      '<td><strong>' + ag.nome + '</strong><br><small style="color:#8892b0;">' + ag.url + '</small></td>' +
      '<td>' + ag.inicio + ' às ' + ag.fim + '</td>' +
      '<td>' + diasTexto + '</td>' +
      '<td>' +
        '<div class="action-btns">' +
          '<button class="btn-test" onclick="testarAgendamento(' + ag.id + ')">▶ Testar</button>' +
          '<button class="btn-del" onclick="excluirAgendamento(' + ag.id + ')">Excluir</button>' +
        '</div>' +
      '</td>';

    listaAgendamentosEl.appendChild(tr);
  }
}

window.testarAgendamento = function (id) {
  for (var i = 0; i < agendamentos.length; i++) {
    if (agendamentos[i].id === id) {
      iniciarStream(agendamentos[i], true);
      break;
    }
  }
};

window.excluirAgendamento = function (id) {
  if (tocandoAtualmente && tocandoAtualmente.id === id) {
    pararReproducao(false);
  }
  agendamentos = agendamentos.filter(function (ag) {
    return ag.id !== id;
  });
  salvarERenderizar();
};

// Inicializa a tela
renderizarTabela();
atualizarRelogioEAgendamentos();