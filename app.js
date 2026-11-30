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
var tocandoAtualmente = null; // Guarda o objeto do agendamento ou teste manual em execução
var modoManual = false;
var timerReconexao = null;

var nomesDias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// 1. REGISTRO DO SERVICE WORKER (PWA)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js').catch(function (err) {
      console.log('Aviso Service Worker:', err);
    });
  });
}

// 2. DESTRAVAMENTO DE ÁUDIO (AUTOPLAY)
btnAtivar.addEventListener('click', function () {
  // Toca um pulso silencioso via AudioContext para liberar o áudio no Chrome
  try {
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    var ctx = new AudioCtx();
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    gain.gain.value = 0; // Mudo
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

// 3. CONTROLE DE VOLUME E PARADA MANUAL
volumeSlider.addEventListener('input', function () {
  audioPlayer.volume = volumeSlider.value;
  volumeValorEl.textContent = Math.round(volumeSlider.value * 100) + '%';
});

btnParar.addEventListener('click', function () {
  pararReproducao(true);
});

// 4. FUNÇÕES DE REPRODUÇÃO E RECONEXÃO AUTOMÁTICA (WATCHDOG)
function iniciarStream(item, isManual) {
  if (tocandoAtualmente && tocandoAtualmente.id === item.id && !audioPlayer.paused) {
    return; // Já está tocando este mesmo link
  }

  limparWatchdog();
  tocandoAtualmente = item;
  modoManual = Boolean(isManual);

  programaAtualEl.textContent = item.nome + (modoManual ? ' (Teste Manual)' : '');
  urlAtualEl.textContent = item.url;
  btnParar.disabled = false;

  conectarAudio(item.url);
}

function conectarAudio(urlOriginal) {
  atualizarStatusConexao('CONECTANDO AO STREAM...', 'reconnecting');

  // Adiciona parâmetro anti-cache para forçar sinal ao vivo em reconexões
  var separador = urlOriginal.indexOf('?') !== -1 ? '&' : '?';
  var urlSemCache = urlOriginal + separador + 'nocache=' + Date.now();

  audioPlayer.src = urlSemCache;
  audioPlayer.load();

  var playPromise = audioPlayer.play();
  if (playPromise !== undefined) {
    playPromise
      .then(function () {
        indicadorNoAr.classList.add('playing');
        atualizarStatusConexao('NO AR (SINAL ESTÁVEL)', 'ok');
      })
      .catch(function (erro) {
        console.warn('Falha ao iniciar play:', erro);
        indicadorNoAr.classList.remove('playing');
        atualizarStatusConexao('BLOQUEADO OU OFFLINE - TENTANDO...', 'error');
        agendarReconexao();
      });
  }
}

function agendarReconexao() {
  if (!tocandoAtualmente) return;
  if (timerReconexao) return; // Já existe uma tentativa agendada

  atualizarStatusConexao('SINAL CAIU - RECONECTANDO EM 3s...', 'reconnecting');
  indicadorNoAr.classList.remove('playing');

  timerReconexao = setTimeout(function () {
    timerReconexao = null;
    if (tocandoAtualmente) {
      conectarAudio(tocandoAtualmente.url);
    }
  }, 3000);
}

function limparWatchdog() {
  if (timerReconexao) {
    clearTimeout(timerReconexao);
    timerReconexao = null;
  }
}

function pararReproducao(foiManual) {
  limparWatchdog();
  audioPlayer.pause();
  audioPlayer.removeAttribute('src');
  audioPlayer.load();

  indicadorNoAr.classList.remove('playing');
  btnParar.disabled = true;
  atualizarStatusConexao('EM ESPERA', 'idle');

  if (foiManual && tocandoAtualmente) {
    // Marca que este agendamento foi parado manualmente hoje para não religar no segundo seguinte
    tocandoAtualmente.ignorarHoje = new Date().toDateString();
  }

  tocandoAtualmente = null;
  modoManual = false;
  programaAtualEl.textContent = 'Nenhum agendamento ativo no momento';
  urlAtualEl.textContent = 'Aguardando horário programado...';
}

function atualizarStatusConexao(texto, classe) {
  statusConexaoEl.textContent = texto;
  statusConexaoEl.className = 'conn-badge ' + classe;
}

// Eventos do Player HTML5 para disparar reconexão imediata
audioPlayer.addEventListener('playing', function () {
  limparWatchdog();
  indicadorNoAr.classList.add('playing');
  atualizarStatusConexao('NO AR (SINAL ESTÁVEL)', 'ok');
});

audioPlayer.addEventListener('error', function () {
  if (tocandoAtualmente) agendarReconexao();
});

audioPlayer.addEventListener('stalled', function () {
  if (tocandoAtualmente) agendarReconexao();
});

audioPlayer.addEventListener('ended', function () {
  if (tocandoAtualmente) agendarReconexao();
});

// 5. RELÓGIO E VERIFICADOR DE HORÁRIOS (RODA A CADA 1 SEGUNDO)
function atualizarRelogioEAgendamentos() {
  var agora = new Date();
  var horas = String(agora.getHours()).padStart(2, '0');
  var minutos = String(agora.getMinutes()).padStart(2, '0');
  var segundos = String(agora.getSeconds()).padStart(2, '0');
  var horaAtualStr = horas + ':' + minutos + ':' + segundos;

  relogioEl.textContent = horaAtualStr;

  var opcoesData = { weekday: 'long', day: 'numeric', month: 'long' };
  dataAtualEl.textContent = agora.toLocaleDateString('pt-BR', opcoesData);

  // Se estiver em teste manual, não interfere pelo relógio
  if (modoManual) return;

  var diaSemanaHoje = agora.getDay(); // 0 (Dom) a 6 (Sáb)
  var dataHojeStr = agora.toDateString();
  var agendamentoEncontrado = null;

  for (var i = 0; i < agendamentos.length; i++) {
    var ag = agendamentos[i];
    var diaValido = ag.dias.indexOf(diaSemanaHoje) !== -1;

    // Garante formato HH:MM:SS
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
    // Existe um programa para tocar agora
    if (!tocandoAtualmente || tocandoAtualmente.id !== agendamentoEncontrado.id) {
      iniciarStream(agendamentoEncontrado, false);
    } else if (audioPlayer.paused && !timerReconexao) {
      // Watchdog extra: se pausou sozinho sem timer ativo, força reconexão
      agendarReconexao();
    }
  } else {
    // Nenhum programa agendado para este horário
    if (tocandoAtualmente && !modoManual) {
      pararReproducao(false);
    }
  }
}

setInterval(atualizarRelogioEAgendamentos, 1000);

// 6. CADASTRO E LISTAGEM DE AGENDAMENTOS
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

  // Remarca Seg a Sex por padrão após limpar
  var todosCheck = document.querySelectorAll('.days-checkboxes input');
  for (var j = 0; j < todosCheck.length; j++) {
    var val = parseInt(todosCheck[j].value, 10);
    todosCheck[j].checked = (val >= 1 && val <= 5);
  }
});

function salvarERenderizar() {
  localStorage.setItem('pwa_agendamentos_links', JSON.stringify(agendamentos));
  renderizarTabela();
}

function renderizarTabela() {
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