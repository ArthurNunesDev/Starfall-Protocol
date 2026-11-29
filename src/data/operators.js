const stat = (label, value) => Object.freeze({ label, value });
const ability = (id, name, category, key, description, stats) => Object.freeze({
  id, name, category, key, description, stats: Object.freeze(stats.map(([label, value]) => stat(label, value))),
});
const passive = (id, name, category, description, stats) => ability(id, name, category, null, description, stats);

export const OPERATORS = Object.freeze([
  Object.freeze({
    id: "operator-01", name: "Operador 01", className: "Assalto",
    summary: "Combatente versátil de linha de frente, com mobilidade, controle de área e dano concentrado.",
    speed: 250, shieldPerWave: 25, portrait: "./assets/sprites/soldier.webp",
    previewStats: Object.freeze([stat("Integridade", "10 HP"), stat("Movimento", "250 u/s"), stat("Arma", "Fuzil de Pulso"), stat("Escudo / wave", "+25")]),
    attributes: Object.freeze([stat("Integridade máxima", "10"), stat("Velocidade", "250 unidades/s"), stat("Escudo por wave", "+25"), stat("Acúmulo de escudo", "Sem limite")]),
    weapon: Object.freeze({ name: "Fuzil de Pulso", description: "Disparo automático com prioridade para o alvo sob o cursor.", damage: 1, interval: 1.5, targetRange: 300, projectileRange: 340 }),
    abilities: Object.freeze([
      ability("salto-de-fenda","Salto de Fenda","mobilidade","Q","Teletransporta em direção à mira, deixa um rastro que causa dano e chega com um estalo que fere quem está em volta.",[["Distância","250 unidades"],["Cargas","2"],["Recarga de carga","1 a cada 5 s"],["Dano do rastro","5/s por 2 s"],["Dano na chegada","4 (raio 70)"]]),
      ability("onda-de-pulso","Onda de Pulso","ofensiva","Z","Explosão circular que causa dano, atordoa por um instante e empurra inimigos.",[["Dano","8"],["Raio","160"],["Atordoamento","0,4 s"],["Empurrão","120"],["Recarga","8 s"]]),
      ability("sobrecarga","Sobrecarga","ofensiva","X","Dobra temporariamente a cadência do Fuzil de Pulso e acelera o operador.",[["Cadência","2×"],["Velocidade","+20%"],["Duração","8 s"],["Recarga","20 s"]]),
      ability("drone-sentinela","Drone Sentinela","ofensiva","C","Drones orbitais atacam automaticamente.",[["Dano","4"],["Intervalo","1 s"],["Duração","10 s"],["Máximo","3"],["Recarga","4 s"]]),
    ]),
    ultimate: Object.freeze({ name:"Laser Gigante", key:"V", description:"Segure V para carregar e solte para disparar. A carga completa ativa o estágio verde.", phases:Object.freeze([{from:0,to:5,label:"Normal",color:"normal"},{from:5,to:9.9,label:"Vermelho",color:"red"},{from:9.9,to:10,label:"Verde",color:"green"}]), stats:Object.freeze([stat("Dano","20 + 10 por segundo"),stat("Dano máximo normal","120"),stat("Dano verde","174"),stat("Recarga","50 s")]), buff:Object.freeze({duration:30,trigger:"Carga acima de 5 s ou carga completa",effects:Object.freeze([stat("Dano vermelho","+25%"),stat("Dano verde","+45%"),stat("Cadência","+25%")]),end:"O bônus dura 30 s."}) }),
    passives: Object.freeze([
      passive("escudo-de-energia","Escudo de Energia","defensiva","Recebe escudo no início de cada wave.",[["Escudo por wave","+25"]]),
      passive("nucleo-instavel","Núcleo Instável","passiva","Abates têm 10% de chance de causar uma explosão próxima.",[["Chance","10%"],["Raio","80"],["Dano","6"]]),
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
      ability("ariete","Aríete","mobilidade","Q","Avança 160 unidades, atropela e atordoa inimigos e converte os acertos em escudo.",[["Distância","160"],["Dano","8 por inimigo"],["Atordoamento","0,6 s"],["Escudo","10 por inimigo"],["Limite","5 inimigos"],["Recarga","7 s"]]),
      ability("muralha-hexagonal","Muralha Hexagonal","defensiva","Z","Cria uma parede de energia que bloqueia projéteis, prende Crawlers e dá choque em quem encosta.",[["Duração","5 s"],["Crawler preso","Até 2"],["Dano de contato","4/s"],["Recarga","10 s"]]),
      ability("provocacao-gravitacional","Provocação Gravitacional","controle","X","Atrai inimigos próximos por 1,5 s e termina com uma onda de dano.",[["Raio","220"],["Duração","1,5 s"],["Dano final","12"],["Recarga","18 s"]]),
      ability("ancoragem","Ancoragem","defensiva","C","Fica imóvel por 6 s, reduz dano no escudo em 50%, reflete projéteis e solta uma onda de choque a cada segundo.",[["Duração","6 s"],["Redução","50%"],["Dano da onda","3 a cada 1 s (raio 110)"],["Recarga","16 s"]]),
    ]),
    ultimate:Object.freeze({name:"Reservatório",key:"V",description:"Toque V para armazenar por até 6 s o dano que seria recebido na vida. Toque novamente ou aguarde o fim para liberar uma onda proporcional ao dano guardado.",stats:Object.freeze([stat("Duração de armazenamento","6 s"),stat("Raio","140 a 320"),stat("Dano","20 + 1,5 por ponto guardado (limite 100)"),stat("Recarga","60 s")])}),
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
      ability("passo-fantasma","Passo Fantasma","mobilidade","Q","Blink de 220 unidades e deixa um holograma-isca que atrai Spitters e explode quando some.",[["Distância","220"],["Isca","3 s"],["Dano da explosão","8 (raio 90)"],["Cargas","2 (recarga sequencial de 6 s)"],["Recarga","6 s"]]),
      ability("marca-de-caca","Marca de Caça","ofensiva","Z","Marca o inimigo com maior vida em até 450 unidades: ele recebe o dobro de dano e fica mais lento.",[["Alcance","450"],["Bônus de dano recebido","+100%"],["Lentidão","−30%"],["Duração","6 s"],["Recarga","9 s"],["Extra","Abate marcado recarrega Z"]]),
      ability("foco-absoluto","Foco Absoluto","ofensiva","X","Por 5 s, os disparos causam o dobro de dano e atravessam todos os inimigos; o movimento fica mais lento.",[["Duração","5 s"],["Bônus de dano","+100%"],["Movimento","−30%"],["Recarga","18 s"]]),
      ability("baliza-de-sinal","Baliza de Sinal","controle","C","Implanta uma baliza que amplifica dano recebido e prioriza a mira.",[["Raio","170"],["Dano recebido","+50%"],["Duração","10 s"],["Recarga","14 s"]]),
    ]),
    ultimate:Object.freeze({name:"Retrocesso",key:"V",description:"Retorna pelo caminho registrado dos últimos 5 s, causa dano aos inimigos atravessados e restaura posição, vida e escudo do início do trajeto. Concede 1 s de invulnerabilidade.",stats:Object.freeze([stat("Janela gravada","5 s"),stat("Dano no trajeto","12 por inimigo atingido"),stat("Restauração","Posição, vida e escudo"),stat("Invulnerabilidade","1 s"),stat("Recarga","75 s")])}),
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
      ability("troca-de-torreta","Troca de Torreta","mobilidade","Q","Troca de lugar com a torreta mais próxima (sem torreta, um blink curto) e chega dando um choque que atordoa.",[["Alcance do blink","150"],["Prioridade","Torreta mais próxima"],["Dano na chegada","4 (raio 80)"],["Atordoamento","0,5 s"],["Recarga","8 s"]]),
      ability("pulso-emp","Pulso EMP","controle","Z","Atordoa inimigos próximos e interrompe disparos dos Spitters.",[["Raio","170"],["Dano","6"],["Atordoamento","2 s"],["Spitter sem disparar","4 s"],["Recarga","12 s"]]),
      ability("sobrecarga-de-rede","Sobrecarga de Rede","ofensiva","X","Dobra por 8 s a cadência das construções e ativa arcos elétricos entre elas.",[["Cadência","2×"],["Dano dos arcos","10/s"],["Duração","8 s"],["Recarga","20 s"]]),
      ability("torreta-sentinela","Torreta Sentinela","ofensiva","C","Implanta até duas torretas que atacam automaticamente.",[["Quantidade","Até 2"],["Dano","2"],["Intervalo","0,6 s"],["Alcance","220"],["Duração","18 s"],["Recarga","6 s"]]),
    ]),
    ultimate:Object.freeze({name:"Protocolo Hackear",key:"V",description:"Mire em um inimigo e toque V para convertê-lo em aliado por 12 s. Um Bloater explode no grupo inimigo ao final. O Boss é imune à conversão e fica atordoado por 4 s.",stats:Object.freeze([stat("Duração do aliado","12 s"),stat("Bloater","Explode ao terminar"),stat("Boss","Imune; atordoado por 4 s"),stat("Recarga","65 s")])}),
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
      ability("pulso-restaurador","Pulso Restaurador","defensiva","Z","Onda de nanitos que cura você e os aliados em volta e fere e empurra os inimigos.",[["Cura","25% da vida máxima"],["Raio","230"],["Dano","6"],["Recarga","12 s"]]),
      ability("campo-de-estase","Campo de Estase","controle","X","Lança um campo na mira: inimigos dentro ficam 60% mais lentos e levam dano; aliados dentro regeneram vida.",[["Raio","130"],["Duração","5 s"],["Dano","3/s"],["Regeneração","3% da vida por segundo"],["Recarga","16 s"]]),
      ability("injecao-adrenal","Injeção Adrenal","ofensiva","C","Injeta adrenalina em você e nos aliados em volta: Pressa (+40% de velocidade e +30% de cadência) e um pouco de escudo.",[["Raio","260"],["Duração","6 s"],["Escudo","10"],["Recarga","18 s"]]),
    ]),
    ultimate:Object.freeze({name:"Protocolo Fênix",key:"V",description:"Levanta na hora todos os aliados caídos ao seu lado, cura todo o esquadrão por completo e solta uma onda que fere e empurra os inimigos em volta.",stats:Object.freeze([stat("Aliados caídos","Voltam com 50% da vida e 2 s de proteção"),stat("Cura","100% da vida de todos"),stat("Dano da onda","25 (raio 260)"),stat("Recarga","80 s")])}),
    passives:Object.freeze([
      passive("triagem","Triagem","defensiva","Curas em quem está abaixo de 35% da vida são 50% mais fortes.",[["Limite","35% da vida"],["Bônus","+50% de cura"]]),
      passive("autorreparo","Autorreparo","defensiva","Depois de 4 s sem levar dano, regenera vida aos poucos.",[["Espera","4 s"],["Regeneração","1,5% da vida por segundo"]]),
    ]),
  }),
]);

export const EXTRA_WEAPONS = Object.freeze([
  Object.freeze({id:"pulse-pistol",name:"Pistola de Pulso",damage:0.6,interval:0.5,range:260}),
  Object.freeze({id:"grenade-launcher",name:"Lança-Granadas",damage:4,interval:2.2,range:300,radius:70}),
  Object.freeze({id:"plasma-blade",name:"Lâmina de Plasma",damage:2,interval:0.7,range:90,arc:100}),
]);