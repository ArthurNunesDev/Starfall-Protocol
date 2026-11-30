const stat = (label, value) => Object.freeze({ label, value });
// Número com vírgula (1.5 → "1,5").
const decimal = (value) => String(Math.round(value * 100) / 100).replace(".", ",");
// Dano no estilo LoL: base + uma fração do atributo Dano do personagem.
// Ex.: scaled("Dano", 3, 0.5) → "3 (+50% Dano)". O HUD mostra o valor atual.
export const scaled = (label, base, ratio, suffix = "") => Object.freeze({
  label, value: `${decimal(base)} (+${Math.round(ratio * 100)}% Dano)${suffix}`, scaling: Object.freeze({ base, ratio, suffix }),
});
const row = (entry) => (Array.isArray(entry) ? stat(entry[0], entry[1]) : entry);
const ability = (id, name, category, key, description, stats, extra = {}) => Object.freeze({
  id, name, category, key, description, stats: Object.freeze(stats.map(row)), ...extra,
});
const passive = (id, name, category, description, stats) => ability(id, name, category, null, description, stats);
const ultimate = (id, name, description, stats, extra = {}) => ability(id, name, "ultimate", "V", description, stats, extra);

// Operador 01: três variações por tecla (Q Z X C V); a primeira de cada é a padrão.
// short: nome curto que aparece embaixo do bloco no HUD.
const OPERATOR_ONE_LOADOUT = Object.freeze({
  Q: Object.freeze([
    ability("salto-de-fenda", "Salto de Fenda", "mobilidade", "Q", "Teletransporta até a mira atravessando paredes, deixa um rastro que causa dano e chega com um estalo que fere quem está em volta.",
      [["Distância", "250"], ["Cargas", "2 (1 a cada 5 s)"], scaled("Dano do rastro", 2, 0.3, "/s por 2 s"), scaled("Dano na chegada", 2, 0.2, " (raio 70)")], { short: "Fenda" }),
    ability("investida-de-pulso", "Investida de Pulso", "mobilidade", "Q", "Dash em linha reta até a mira (para nas paredes), invulnerável no caminho. Quem for atravessado leva dano e fica atordoado; cada inimigo atingido devolve 0,5 s da recarga.",
      [["Distância", "230"], scaled("Dano", 4, 0.4, " por inimigo"), ["Atordoamento", "0,3 s"], ["Invulnerável", "0,25 s"], ["Recarga", "5 s (−0,5 s por inimigo)"]], { short: "Investida" }),
    ability("recuo-tatico", "Recuo Tático", "mobilidade", "Q", "Salta para trás, para longe da mira, e deixa uma carga de choque no ponto de partida. Logo depois do salto, todos os tiros da arma são críticos.",
      [["Distância", "170"], scaled("Carga de choque", 5, 0.5, " (raio 110)"), ["Atordoamento", "0,8 s"], ["Tiros críticos", "2,5 s"], ["Recarga", "7 s"]], { short: "Recuo" }),
  ]),
  Z: Object.freeze([
    ability("onda-de-pulso", "Onda de Pulso", "ofensiva", "Z", "Explosão circular que causa dano, atordoa por um instante e empurra inimigos.",
      [scaled("Dano", 3, 0.5), ["Raio", "160"], ["Atordoamento", "0,4 s"], ["Empurrão", "120"], ["Recarga", "8 s"]], { short: "Pulso" }),
    ability("disparo-de-choque", "Disparo de Choque", "controle", "Z", "Dispara uma onda de choque em linha até a mira: fere, empurra para longe e deixa os inimigos mais lentos.",
      [["Alcance", "420 (largura 70)"], scaled("Dano", 4, 0.7), ["Empurrão", "160"], ["Lentidão", "40% por 2 s"], ["Recarga", "7 s"]], { short: "Choque" }),
    ability("pulso-magnetico", "Pulso Magnético", "controle", "Z", "Puxa para perto os inimigos em volta e os marca: os marcados recebem mais dano de todas as fontes.",
      [["Raio", "240"], scaled("Dano", 2, 0.3), ["Marca", "+25% de dano recebido por 4 s"], ["Recarga", "10 s"]], { short: "Ímã" }),
  ]),
  X: Object.freeze([
    ability("sobrecarga", "Sobrecarga", "ofensiva", "X", "Dobra temporariamente a cadência da arma e acelera o operador.",
      [["Cadência", "2×"], ["Velocidade", "+20%"], ["Duração", "8 s"], ["Recarga", "20 s"]], { short: "Sobrecarga" }),
    ability("barreira-de-fase", "Barreira de Fase", "defensiva", "X", "Ganha um escudo temporário. Quando ele acaba ou quebra, explode e empurra os inimigos em volta.",
      [scaled("Escudo", 8, 0.8, " por 5 s"), scaled("Explosão", 3, 0.4, " (raio 130)"), ["Empurrão", "80"], ["Recarga", "16 s"]], { short: "Barreira" }),
    ability("municao-explosiva", "Munição Explosiva", "ofensiva", "X", "Por 7 s, cada acerto da arma explode e fere quem estiver em volta do alvo.",
      [["Duração", "7 s"], scaled("Explosão", 1, 0.15, " por acerto (raio 60)"), ["Recarga", "18 s"]], { short: "Explosiva" }),
  ]),
  C: Object.freeze([
    ability("drone-sentinela", "Drone Sentinela", "ofensiva", "C", "Drones orbitais atacam automaticamente o inimigo mais próximo.",
      [scaled("Dano", 1.5, 0.25), ["Intervalo", "1 s"], ["Duração", "10 s"], ["Máximo", "3"], ["Recarga", "4 s"]], { short: "Drones" }),
    ability("enxame-kamikaze", "Enxame Kamikaze", "ofensiva", "C", "Solta 5 micro-drones que voam até os inimigos mais próximos e explodem ao chegar.",
      [["Drones", "5"], scaled("Dano", 3, 0.35, " cada (raio 55)"), ["Alcance", "420"], ["Recarga", "9 s"]], { short: "Enxame" }),
    ability("drone-guardiao", "Drone Guardião", "defensiva", "C", "Um drone fica colado em você por 12 s: destrói projéteis inimigos que chegam perto, dá escudo de tempos em tempos e dá choque no inimigo mais próximo.",
      [["Duração", "12 s"], ["Bloqueio", "Projéteis a até 90"], scaled("Escudo", 1, 0.1, " a cada 2 s"), scaled("Choque", 1, 0.2, " a cada 1,5 s"), ["Recarga", "18 s"]], { short: "Guardião" }),
  ]),
  V: Object.freeze([
    ultimate("laser-gigante", "Laser Gigante", "Segure V para carregar e solte para disparar. A carga completa ativa o estágio verde.",
      [scaled("Dano", 8, 1.2), scaled("Por segundo de carga", 4, 0.6), ["Carga completa", "×1,45 (verde)"], ["Recarga", "50 s"]],
      { short: "Laser",
        phases: Object.freeze([{ from: 0, to: 5, label: "Normal", color: "normal" }, { from: 5, to: 9.9, label: "Vermelho", color: "red" }, { from: 9.9, to: 10, label: "Verde", color: "green" }]),
        buff: Object.freeze({ duration: 30, trigger: "Carga acima de 5 s ou carga completa", effects: Object.freeze([stat("Dano vermelho", "+25%"), stat("Dano verde", "+45%"), stat("Cadência", "+25%")]), end: "O bônus dura 30 s." }) }),
    ultimate("holograma-de-combate", "Holograma de Combate", "Projeta uma cópia holográfica sua na mira por 12 s: ela atira no inimigo mais próximo e atrai os inimigos em volta. No fim, explode.",
      [["Duração", "12 s"], ["Alcance", "Até 220 da mira"], scaled("Tiro", 1, 0.2, " a cada 0,4 s"), ["Atração", "Raio 380"], scaled("Explosão final", 6, 0.8, " (raio 160)"), ["Recarga", "60 s"]], { short: "Holograma" }),
    ultimate("modo-overdrive", "Modo Overdrive", "Por 10 s, Q, Z, X e C recarregam 3× mais rápido, a arma atira 40% mais rápido e você corre 25% mais. Cada habilidade usada solta um mini-pulso em volta.",
      [["Duração", "10 s"], ["Recargas", "3× mais rápidas"], ["Cadência", "+40%"], ["Velocidade", "+25%"], scaled("Mini-pulso", 2, 0.3, " (raio 110)"), ["Recarga", "70 s"]], { short: "Overdrive" }),
  ]),
});

export const OPERATORS = Object.freeze([
  Object.freeze({
    id: "operator-01", name: "Operador 01", className: "Assalto",
    summary: "Combatente versátil de linha de frente, com mobilidade, controle de área e dano concentrado.",
    speed: 250, shieldPerWave: 25, portrait: "./assets/sprites/soldier.webp",
    previewStats: Object.freeze([stat("Integridade", "10 HP"), stat("Movimento", "250 u/s"), stat("Arma", "Fuzil de Pulso"), stat("Escudo / wave", "+25")]),
    attributes: Object.freeze([stat("Integridade máxima", "10"), stat("Velocidade", "250 unidades/s"), stat("Escudo por wave", "+25"), stat("Acúmulo de escudo", "Sem limite")]),
    weapon: Object.freeze({ name: "Fuzil de Pulso", description: "Disparo automático com prioridade para o alvo sob o cursor.", damage: 1, interval: 1.5, targetRange: 300, projectileRange: 340 }),
    loadout: OPERATOR_ONE_LOADOUT,
    abilities: Object.freeze(["Q", "Z", "X", "C"].map((key) => OPERATOR_ONE_LOADOUT[key][0])),
    ultimate: OPERATOR_ONE_LOADOUT.V[0],
    passives: Object.freeze([
      passive("escudo-de-energia","Escudo de Energia","defensiva","Recebe escudo no início de cada wave.",[["Escudo por wave","+25"]]),
      passive("nucleo-instavel","Núcleo Instável","passiva","Abates têm 10% de chance de causar uma explosão próxima.",[["Chance","10%"],["Raio","80"],scaled("Dano",2,0.4)]),
      passive("ultimo-recurso","Último Recurso","defensiva","Abaixo de 10% de vida, recebe escudo emergencial uma vez por wave.",[["Escudo","50"],["Duração","5 s"]]),
    ]),
  }),
  Object.freeze({
    id:"operator-02", name:"Vanguarda", className:"Tanque / Controle de zona",
    summary:"Absorve pressão, controla o espaço e transforma dano recebido em ofensiva.",
    speed:215, shieldPerWave:40, portrait:"./assets/sprites/vanguard.webp",
    previewStats:Object.freeze([stat("Integridade","10 HP"),stat("Movimento","215 u/s"),stat("Arma","Canhão de Choque"),stat("Escudo / wave","+40")]),
    attributes:Object.freeze([stat("Integridade máxima","10"),stat("Velocidade","215 unidades/s"),stat("Escudo por wave","+40"),stat("Passivas","Escudo Reativo · Pés de Chumbo")]),
    weapon:Object.freeze({name:"Canhão de Choque",description:"Disparo em cone frontal de 60°, atingindo todos os inimigos próximos e empurrando-os.",damage:3,interval:1.8,targetRange:140,projectileRange:140}),
    abilities:Object.freeze([
      ability("ariete","Aríete","mobilidade","Q","Avança 160 unidades, atropela e atordoa inimigos e converte os acertos em escudo.",[["Distância","160"],scaled("Dano",3,0.5," por inimigo"),["Atordoamento","0,6 s"],["Escudo","10 por inimigo"],["Limite","5 inimigos"],["Recarga","7 s"]]),
      ability("muralha-hexagonal","Muralha Hexagonal","defensiva","Z","Cria uma parede de energia que bloqueia projéteis, prende Crawlers e dá choque em quem encosta.",[["Duração","5 s"],["Crawler preso","Até 2"],scaled("Dano de contato",2,0.2,"/s"),["Recarga","10 s"]]),
      ability("provocacao-gravitacional","Provocação Gravitacional","controle","X","Atrai inimigos próximos por 1,5 s e termina com uma onda de dano.",[["Raio","220"],["Duração","1,5 s"],scaled("Dano final",5,0.7),["Recarga","18 s"]]),
      ability("ancoragem","Ancoragem","defensiva","C","Fica imóvel por 6 s, reduz dano no escudo em 50%, reflete projéteis e solta uma onda de choque a cada segundo.",[["Duração","6 s"],["Redução","50%"],scaled("Dano da onda",1,0.2," a cada 1 s (raio 110)"),["Recarga","16 s"]]),
    ]),
    ultimate:Object.freeze({id:"reservatorio",category:"ultimate",name:"Reservatório",key:"V",description:"Toque V para armazenar por até 6 s o dano que seria recebido na vida. Toque novamente ou aguarde o fim para liberar uma onda proporcional ao dano guardado.",stats:Object.freeze([stat("Duração de armazenamento","6 s"),stat("Raio","140 a 320"),scaled("Dano",8,1.2," + 1,5 por ponto guardado (limite 100)"),stat("Recarga","60 s")])}),
    passives:Object.freeze([
      passive("escudo-reativo","Escudo Reativo","defensiva","Cada golpe absorvido pelo escudo libera uma repulsão ao redor do operador.",[["Raio","90"]]),
      passive("pes-de-chumbo","Pés de Chumbo","defensiva","Imune a efeitos de empurrão.",[["Efeito","Imunidade a empurrão"]]),
    ]),
  }),
  Object.freeze({
    id:"operator-03",name:"Espectro",className:"Atirador / Posicionamento",
    summary:"Elimina alvos prioritários de longa distância e usa mobilidade para escapar.",
    speed:275,shieldPerWave:15,portrait:"./assets/sprites/spectre.webp",
    previewStats:Object.freeze([stat("Integridade","10 HP"),stat("Movimento","275 u/s"),stat("Arma","Rifle Gauss"),stat("Escudo / wave","+15")]),
    attributes:Object.freeze([stat("Integridade máxima","10"),stat("Velocidade","275 unidades/s"),stat("Escudo por wave","+15"),stat("Passivas","Distância = Dano · Reflexo de Predador")]),
    weapon:Object.freeze({name:"Rifle Gauss",description:"Disparo de longo alcance que atravessa até dois inimigos.",damage:4,interval:2.4,targetRange:520,projectileRange:560}),
    abilities:Object.freeze([
      ability("passo-fantasma","Passo Fantasma","mobilidade","Q","Blink de 220 unidades e deixa um holograma-isca que atrai Spitters e explode quando some.",[["Distância","220"],["Isca","3 s"],scaled("Dano da explosão",3,0.5," (raio 90)"),["Cargas","2 (recarga sequencial de 6 s)"],["Recarga","6 s"]]),
      ability("marca-de-caca","Marca de Caça","ofensiva","Z","Marca o inimigo com maior vida em até 450 unidades: ele recebe o dobro de dano e fica mais lento.",[["Alcance","450"],["Bônus de dano recebido","+100%"],["Lentidão","−30%"],["Duração","6 s"],["Recarga","9 s"],["Extra","Abate marcado recarrega Z"]]),
      ability("foco-absoluto","Foco Absoluto","ofensiva","X","Por 5 s, os disparos causam o dobro de dano e atravessam todos os inimigos; o movimento fica mais lento.",[["Duração","5 s"],["Bônus de dano","+100%"],["Movimento","−30%"],["Recarga","18 s"]]),
      ability("baliza-de-sinal","Baliza de Sinal","controle","C","Implanta uma baliza que amplifica dano recebido e prioriza a mira.",[["Raio","170"],["Dano recebido","+50%"],["Duração","10 s"],["Recarga","14 s"]]),
    ]),
    ultimate:Object.freeze({id:"retrocesso",category:"ultimate",name:"Retrocesso",key:"V",description:"Retorna pelo caminho registrado dos últimos 5 s, causa dano aos inimigos atravessados e restaura posição, vida e escudo do início do trajeto. Concede 1 s de invulnerabilidade.",stats:Object.freeze([stat("Janela gravada","5 s"),scaled("Dano no trajeto",5,0.7," por inimigo atingido"),stat("Restauração","Posição, vida e escudo"),stat("Invulnerabilidade","1 s"),stat("Recarga","75 s")])}),
    passives:Object.freeze([
      passive("distancia-dano","Distância = Dano","ofensiva","Aumenta o dano conforme a distância do alvo acima de 150 unidades.",[["Bônus","1% por unidade"],["Limite","+100%"]]),
      passive("reflexo-predador","Reflexo de Predador","passiva","Abates realizados a mais de 300 unidades reduzem as recargas.",[["Redução","1 s em todas as recargas"]]),
    ]),
  }),
  Object.freeze({
    id:"operator-04",name:"Arquiteto",className:"Engenheiro / Construções",
    summary:"Monta uma rede de torretas e eletrônica para controlar e eliminar grupos.",
    speed:245,shieldPerWave:25,portrait:"./assets/sprites/architect.webp",
    previewStats:Object.freeze([stat("Integridade","10 HP"),stat("Movimento","245 u/s"),stat("Arma","Emissor de Arco"),stat("Escudo / wave","+25")]),
    attributes:Object.freeze([stat("Integridade máxima","10"),stat("Velocidade","245 unidades/s"),stat("Escudo por wave","+25"),stat("Passivas","Rede Neural · Reciclagem")]),
    weapon:Object.freeze({name:"Emissor de Arco",description:"Raio elétrico que encadeia até três inimigos, reduzindo o dano em 25% a cada salto.",damage:1,interval:1.1,targetRange:240,projectileRange:240}),
    abilities:Object.freeze([
      ability("troca-de-torreta","Troca de Torreta","mobilidade","Q","Troca de lugar com a torreta mais próxima (sem torreta, um blink curto) e chega dando um choque que atordoa.",[["Alcance do blink","150"],["Prioridade","Torreta mais próxima"],scaled("Dano na chegada",2,0.2," (raio 80)"),["Atordoamento","0,5 s"],["Recarga","8 s"]]),
      ability("pulso-emp","Pulso EMP","controle","Z","Atordoa inimigos próximos e interrompe disparos dos Spitters.",[["Raio","170"],scaled("Dano",2,0.4),["Atordoamento","2 s"],["Spitter sem disparar","4 s"],["Recarga","12 s"]]),
      ability("sobrecarga-de-rede","Sobrecarga de Rede","ofensiva","X","Dobra por 8 s a cadência das construções e ativa arcos elétricos entre elas.",[["Cadência","2×"],scaled("Dano dos arcos",4,0.6,"/s"),["Duração","8 s"],["Recarga","20 s"]]),
      ability("torreta-sentinela","Torreta Sentinela","ofensiva","C","Implanta até duas torretas que atacam automaticamente.",[["Quantidade","Até 2"],scaled("Dano",1,0.1),["Intervalo","0,6 s"],["Alcance","220"],["Duração","18 s"],["Recarga","6 s"]]),
    ]),
    ultimate:Object.freeze({id:"protocolo-hackear",category:"ultimate",name:"Protocolo Hackear",key:"V",description:"Mire em um inimigo e toque V para convertê-lo em aliado por 12 s. Um Bloater explode no grupo inimigo ao final. O Boss é imune à conversão e fica atordoado por 4 s.",stats:Object.freeze([stat("Duração do aliado","12 s"),stat("Bloater","Explode ao terminar"),stat("Boss","Imune; atordoado por 4 s"),stat("Recarga","65 s")])}),
    passives:Object.freeze([
      passive("rede-neural","Rede Neural","passiva","Cada construção ativa aumenta a cadência do operador e das outras construções.",[["Bônus por construção","+10%"],["Limite","+40%"]]),
      passive("reciclagem","Reciclagem","passiva","Abates têm chance de soltar sucata que reduz recargas.",[["Chance","15%"],["Redução","1 s em todas as recargas"]]),
    ]),
  }),
  Object.freeze({
    id:"operator-05",name:"Égide",className:"Suporte / Cura",
    summary:"Mantém o esquadrão de pé: cura, protege, acelera os aliados e devolve à luta quem caiu.",
    speed:240,shieldPerWave:20,portrait:"./assets/sprites/aegis.webp",
    previewStats:Object.freeze([stat("Integridade","10 HP"),stat("Movimento","240 u/s"),stat("Arma","Lança-Nanitos"),stat("Escudo / wave","+20")]),
    attributes:Object.freeze([stat("Integridade máxima","10"),stat("Velocidade","240 unidades/s"),stat("Escudo por wave","+20"),stat("Passivas","Triagem · Autorreparo")]),
    weapon:Object.freeze({name:"Lança-Nanitos",description:"Dardos de nanitos de cadência média. Cada acerto cura um pouco quem estiver mais ferido por perto (você ou um aliado).",damage:1.2,interval:0.9,targetRange:300,projectileRange:330}),
    abilities:Object.freeze([
      ability("salto-de-socorro","Salto de Socorro","mobilidade","Q","Salta até a mira; se houver um aliado perto do ponto, pousa ao lado dele. Ao chegar, você e o aliado ganham escudo.",[["Distância","200"],["Escudo","15 (você e o aliado)"],["Recarga","7 s"]]),
      ability("pulso-restaurador","Pulso Restaurador","defensiva","Z","Onda de nanitos que cura você e os aliados em volta e fere e empurra os inimigos.",[["Cura","25% da vida máxima"],["Raio","230"],scaled("Dano",2,0.4),["Recarga","12 s"]]),
      ability("campo-de-estase","Campo de Estase","controle","X","Lança um campo na mira: inimigos dentro ficam 60% mais lentos e levam dano; aliados dentro regeneram vida.",[["Raio","130"],["Duração","5 s"],scaled("Dano",1,0.2,"/s"),["Regeneração","3% da vida por segundo"],["Recarga","16 s"]]),
      ability("injecao-adrenal","Injeção Adrenal","ofensiva","C","Injeta adrenalina em você e nos aliados em volta: Pressa (+40% de velocidade e +30% de cadência) e um pouco de escudo.",[["Raio","260"],["Duração","6 s"],["Escudo","10"],["Recarga","18 s"]]),
    ]),
    ultimate:Object.freeze({id:"protocolo-fenix",category:"ultimate",name:"Protocolo Fênix",key:"V",description:"Levanta na hora todos os aliados caídos ao seu lado, cura todo o esquadrão por completo e solta uma onda que fere e empurra os inimigos em volta.",stats:Object.freeze([stat("Aliados caídos","Voltam com 50% da vida e 2 s de proteção"),stat("Cura","100% da vida de todos"),scaled("Dano da onda",10,1.5," (raio 260)"),stat("Recarga","80 s")])}),
    passives:Object.freeze([
      passive("triagem","Triagem","defensiva","Curas em quem está abaixo de 35% da vida são 50% mais fortes.",[["Limite","35% da vida"],["Bônus","+50% de cura"]]),
      passive("autorreparo","Autorreparo","defensiva","Depois de 4 s sem levar dano, regenera vida aos poucos.",[["Espera","4 s"],["Regeneração","1,5% da vida por segundo"]]),
    ]),
  }),
]);

export const SLOT_KEYS = Object.freeze(["Q", "Z", "X", "C", "V"]);
// Loadout de cada operador: lista de variações por tecla. Quem ainda não tem
// variações usa a própria habilidade como única opção.
export function loadoutOf(operator) {
  if (operator?.loadout) return operator.loadout;
  const slots = {};
  ["Q", "Z", "X", "C"].forEach((key, index) => { slots[key] = Object.freeze([operator.abilities[index]]); });
  slots.V = Object.freeze([operator.ultimate]);
  return Object.freeze(slots);
}

export const EXTRA_WEAPONS = Object.freeze([
  Object.freeze({id:"pulse-pistol",name:"Pistola de Pulso",damage:0.6,interval:0.5,range:260}),
  Object.freeze({id:"grenade-launcher",name:"Lança-Granadas",damage:4,interval:2.2,range:300,radius:70}),
  Object.freeze({id:"plasma-blade",name:"Lâmina de Plasma",damage:2,interval:0.7,range:90,arc:100}),
]);