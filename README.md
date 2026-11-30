# Starfall Protocol

[![Publicação no GitHub Pages](https://github.com/ArthurNunesDev/Starfall-Protocol/actions/workflows/deploy.yml/badge.svg)](https://github.com/ArthurNunesDev/Starfall-Protocol/actions/workflows/deploy.yml)

## Jogue

**[Acessar Starfall Protocol](https://arthurnunesdev.github.io/Starfall-Protocol/)**

O jogo é publicado automaticamente pelo GitHub Actions a cada atualização enviada para a branch `main`.

Jogo Survivors-like sci-fi desenvolvido individualmente com **HTML, CSS e JavaScript puro**, utilizando Canvas 2D e módulos ES.

## Conceito

Em um universo sci-fi original, sobreviva a hordas temporizadas em uma experiência top-down. Elimine inimigos, colete experiência, evolua durante cada partida e desbloqueie personagens ao cumprir objetivos.

## Tecnologias

- HTML5 e CSS3
- JavaScript ES Modules
- Canvas 2D
- LocalStorage para persistência do perfil e da sessão ativa
- WebRTC (API nativa do navegador) para o multijogador online
- GitHub Pages

O projeto não utiliza bibliotecas, frameworks ou engines de jogos.

## Executar localmente

Como o projeto utiliza módulos JavaScript, execute-o por um servidor HTTP local.

Com Python:

```bash
python -m http.server 8000
```

Acesse `http://localhost:8000`.

## Estrutura atual

```text
.
├── index.html
├── README.md
├── assets/
│   └── sprites/
│       └── soldier.webp
├── src/
│   ├── main.js
│   ├── audio/
│   │   ├── AudioEngine.js
│   │   ├── MusicPlayer.js
│   │   ├── gameSounds.js
│   │   ├── musicDirector.js
│   │   ├── sfx.js
│   │   ├── synth.js
│   │   ├── tracks.js
│   │   └── uiSounds.js
│   ├── core/
│   │   ├── Camera.js
│   │   ├── Game.js
│   │   ├── GameLoop.js
│   │   ├── GameSession.js
│   │   ├── Input.js
│   │   ├── Obstacles.js
│   │   ├── Player.js
│   │   ├── PlayerProfile.js
│   │   ├── Renderer.js
│   │   ├── enemyDrops.js
│   │   └── World.js
│   ├── maps/
│   │   ├── MapScenery.js
│   │   ├── obstacles.js
│   │   ├── scenery.js
│   │   ├── containment/
│   │   │   └── layout.js
│   │   └── lunar/
│   │       └── layout.js
│   ├── net/
│   │   ├── GuestGame.js
│   │   ├── MultiplayerController.js
│   │   ├── PeerLink.js
│   │   ├── RemoteInput.js
│   │   ├── RoomSignal.js
│   │   ├── signalCodec.js
│   │   └── wire.js
│   └── ui/
│       ├── abilityHud.js
│       ├── abilityIcons.js
│       ├── MainMenu.js
│       ├── MenuBackdrop.js
│       ├── PauseMenu.js
│       ├── PixelLogo.js
│       ├── stickyActions.js
│       ├── ScreenManager.js
│       └── StartupScreen.js
└── styles/
    ├── flow.css
    ├── home.css
    ├── main.css
    ├── menu.css
    ├── multiplayer.css
    └── pause.css
```

## Planejamento

1. **Fundação:** estrutura, Canvas, loop principal e entrada do teclado.
2. **Interface:** inicialização, menu principal com fundo animado, telas secundárias e tela "Como jogar".
3. **Jogador:** movimentação, câmera follow, vida e colisões.
4. **Combate:** armas automáticas, habilidades manuais e projéteis.
5. **Hordas:** geração temporizada, inimigos e dificuldade progressiva.
6. **Progressão:** experiência, níveis e aprimoramentos.
7. **Conteúdo:** chefes, novos inimigos, armas e personagens desbloqueáveis.
8. **Finalização:** áudio, persistência, balanceamento e testes.
9. **Publicação:** configuração e validação do GitHub Pages.

## Diretrizes

- Código próprio, sem engines ou bibliotecas de jogos.
- Responsabilidades separadas em módulos.
- Desenvolvimento incremental, com validação a cada etapa.
- Commits em português, pequenos e objetivos.
- Não adicionar funcionalidades fora do escopo definido.

## Fluxo atual

- **Tela inicial:** logotipo em pixel art desenhado por código e, ao fundo, um dos mapas do jogo em "modo demonstração": a câmera passeia pelo cenário enquanto meteoros caem e explodem no chão. O mapa muda a cada visita ao menu, o fundo para durante a partida e fica parado com "reduzir movimento".
- **Jogar:** duas etapas. Em "Escolha seu operador", a lista fica à esquerda (bloqueados aparecem como silhueta, com o que fazer para liberar) e a vitrine à direita mostra o operador animado, atributos, arma e teclas das habilidades, com a ficha completa a um clique. Em "Escolha a missão", mapa e tamanho da arena ficam na mesma tela, com opção de sortear o mapa. A barra com "Iniciar missão" gruda no rodapé em telas pequenas.
- **Como jogar:** objetivo, quedas e hordas, controles, pausa e continuar, experiência, chefes, pontuação e fim de jogo.
- **Jogar online:** criar ou entrar em sala; o código aparece em blocos grandes, fáceis de ditar. No lobby, as cinco vagas do esquadrão (Jogador 1 é o anfitrião) mostram quem entrou e quem escolheu o quê ("Você" e "Aliado"), o anfitrião continua vendo o código e as vagas livres, e o mapa usa os mesmos cartões do modo solo.
- **Personagens:** o operador inicial começa desbloqueado; a seleção é salva no perfil. O operador usa spritesheet pixel art com animações direcionais de idle e corrida; os quadros de combate, dano e morte ficam disponíveis para as próximas etapas.
- **Arsenal:** fica bloqueado até que uma arma seja registrada como desbloqueada.
- **Índice de inimigos:** fica bloqueado até que o jogador derrote e registre seu primeiro inimigo. Itens bloqueados mostram no menu o que fazer para liberá-los.
- **Persistência:** perfil de progressão e sessão ativa usam registros separados no LocalStorage.
- **Pausa (`src/ui/PauseMenu.js`):** **Esc**, **P** ou o botão PAUSAR (também dentro da arena em tela cheia e no celular) param a partida e abrem o menu de pausa com wave, eliminações, tempo e nível, e as opções **Continuar**, **Reiniciar** (pede um segundo clique para confirmar) e **Voltar ao menu**. A música fica mais baixa enquanto está pausado. Trocar de aba no solo pausa sozinho. No co-op a pausa vale para todos: qualquer jogador pausa e qualquer um continua.
- **Placar (segure Tab, como no LoL; ou o botão PLACAR):** um painel com mapa, wave, tempo (e, no co-op, quantos jogadores) e uma linha por operador (no co-op, todo o esquadrão): retrato, nome, vaga (VOCÊ · J2, J3…) na cor do jogador, CAÍDO ou "Escolhendo aprimoramento…", vida, **nível de cada um**, abates, mortes, dano causado, todos os aprimoramentos (ícone na cor da raridade, com o nível) e as poções ativas com os segundos que faltam. O anfitrião conta abates e dano de quem acertou por último e manda o placar aos convidados junto com o estado do jogo. Na partida salva, o placar continua de onde parou.
- **Poções Estelares (`src/core/potions.js`):** raras: a primeira aparece entre 35 e 60 s e as próximas a cada 55–95 s, num ponto livre qualquer do mapa, no máximo duas de cada vez, e somem depois de 45 s (piscam nos últimos 8). O frasco muda de cor e solta um facho de luz; ao aparecer toca um carrilhão, surge "UMA POÇÃO ESTELAR APARECEU NO MAPA", um losango rosa no minimapa e uma seta rosa na borda da tela. Quem passa por cima bebe e recebe um efeito sorteado por 30 s, mostrado em letras grandes e numa lista no canto superior esquerdo com uma barra que esvazia:

| Poção | Efeito por 30 s |
| --- | --- |
| Fúria | 2× dano (arma, habilidades e aprimoramentos) |
| Sabedoria | 1,5× experiência |
| Pressa | +40% de velocidade e +30% de cadência |
| Blindagem | Recebe 50% menos dano |
| Sede de Sangue | Cada abate cura 4% da vida |
| Foco | Habilidades recarregam 2× mais rápido |
| Olho de Águia | +40% de chance de crítico |
| Gravidade | Ímã 4× maior e +25% de experiência |

- **M3A3 Bradley (`src/core/Vehicle.js`):** um veículo de combate blindado fica estacionado em cada mapa, numa clareira perto do centro (minimapa: retângulo cor de areia). Só dirige quem pegou o aprimoramento prata **Motorista de Tanque** (tag VEÍCULO): chegue perto e aperte **F** (no celular, o botão DIRIGIR); **F** de novo sai pela lateral do casco. Com a carta e o tanque fora da tela, uma seta "BRADLEY" mostra onde ele está. Dentro dele o operador não leva dano: quem apanha é a blindagem, e o HUD troca a arma e as habilidades pelas do tanque. A blindagem **não se recupera sozinha** (nem parado, nem com curas do operador): o único jeito de consertar é o aprimoramento ouro **Reparador de Máquinas**. Com ele, a pé e encostado no tanque (até 80 px), o operador solda 4% da blindagem por segundo (faíscas e "CONSERTANDO · X%" em cima do tanque); dirigindo, libera o Reparo de Campo (**C**). Sem a carta, o **C** aparece como BLOQUEADO. As habilidades do operador continuam recarregando e os pets e aprimoramentos passivos seguem junto. No co-op só cabe um motorista; o outro vê o tanque, os tiros e os mísseis do mesmo jeito.

| Bradley | Valor |
| --- | --- |
| Blindagem | 220 + 30 por wave (a nova wave aumenta o máximo, mas não conserta o que já foi perdido) |
| Dano recebido | −25% (e −50% a mais dentro da própria fumaça) |
| Conserto | Só com Reparador de Máquinas: 4%/s a pé, encostado no tanque, ou o **C** dirigindo |
| Velocidade | 210 (ré mais lenta); gira o casco para a direção do movimento |
| Atropelar | 12 de dano por inimigo a cada 0,6 s e empurra (triplo na Investida) |
| Destruído | Explode (60 de dano num raio de 150), ejeta o motorista com 2 s de proteção e um tanque novo chega à garagem em 90 s |
| Canhão 25 mm (arma) | 4 de dano por tiro + metade em área pequena, a cada 0,28 s, alcance 460; a torre mira sozinha (ou no cursor) |
| **Q** Míssil TOW | 55 de dano + 25 em área (raio 95) no inimigo mais forte à vista ou no que está sob o cursor; recarga 7 s |
| **Z** Fumaça | Nuvem de raio 170 por 6 s: projéteis inimigos somem dentro dela; recarga 18 s |
| **X** Investida Blindada | +75% de velocidade por 2,5 s, atropelamento mais forte; recarga 14 s |
| **C** Reparo de Campo | Só com Reparador de Máquinas: conserta 25% da blindagem em 3 s; recarga 35 s |
| **V** Salva de TOW | 6 mísseis de 40 + 20 em área, um em cada inimigo diferente; recarga 45 s |

Todo o dano do tanque cresce 10% por wave e segue Fúria e os bônus de "todo o dano"; abates e dano contam no placar de quem está dirigindo.

- **Continuar:** voltar ao menu pela pausa (ou fechar a página) deixa a partida salva. O menu principal mostra **Continuar** no topo, com a wave, o mapa, o operador e o tempo, e retoma do começo dessa wave com os mesmos aprimoramentos. Ao abrir o jogo, a partida salva não começa sozinha: ela espera no menu. Começar uma partida nova substitui a salva.

## Multijogador online

Modo cooperativo para **até 5 jogadores** (o anfitrião e até 4 convidados), cada um no seu computador ou celular, como no modo solo.

**Como jogar:**

1. O anfitrião abre **Multijogador online** e clica em **Criar sala**.
2. Ele passa aos aliados o **código de 5 letras** (ex.: `K7Q2X`) ou o **link da sala**.
3. Cada aliado digita o código em **Entrar em uma sala**, ou só abre o link. A conexão acontece sozinha; dá para entrar um depois do outro até a sala encher (5 jogadores) ou a missão começar. Quem tentar entrar com a sala cheia ou a missão em andamento vê o aviso e entra sozinho quando abrir uma vaga.
4. Já na sala, cada jogador escolhe o personagem nos cards (com **Ver ficha** para a ficha completa); mais de um pode usar o mesmo. O anfitrião escolhe a zona e o tamanho, e os convidados acompanham a escolha.
5. Com todos os personagens escolhidos, o anfitrião clica em **Iniciar missão** (de 2 a 5 jogadores).

Se o servidor de salas estiver fora do ar, a tela abre a **conexão sem servidor**: o anfitrião envia um convite curto (`SFP2.…`, ~100 caracteres) ou o link dele, e o aliado devolve a resposta. Colar o código já dispara a próxima etapa. Cada convite serve para um jogador; quando ele conecta, aparece o próximo.

**Regras do co-op:**

- Todos os operadores ficam liberados no multijogador. A escolha não altera o perfil, e partidas online não registram progresso, então os desbloqueios do modo solo só acontecem jogando solo.
- Os inimigos perseguem o operador mais próximo.
- **Nível individual:** cada jogador tem a própria experiência e o próprio nível (a bolinha vai para quem a recolhe). Cada nível dá +10 de vida máxima e uma escolha de aprimoramento só para quem subiu. Todo aprimoramento vem de subir de nível (a carta sempre mostra o nível alcançado): o Núcleo Estelar dá experiência a quem recolheu. O chefe derrotado não dá nível: abre a escolha de arma de cada um (veja Armas).
- **Tempo para escolher:** as cartas aparecem com um relógio de **20 s**; se o tempo acabar, uma das cartas é escolhida ao acaso. No co-op a partida não para: quem está escolhendo fica parado, sem atirar, protegido por uma bolha (não leva dano), e os outros veem "ESCOLHENDO" em cima dele, na lista do canto e no placar. No solo o jogo continua parando enquanto você escolhe (o relógio também vale, e para no menu de pausa).
- Cada jogador tem uma vaga (J1 é o anfitrião, J2 a J5 os convidados) e uma cor: etiqueta com vaga e nível em cima do operador, a mesma cor na lista do canto esquerdo, no minimapa, na seta da borda e no placar. Você aparece sempre em ciano.
- Quem é abatido acompanha um aliado e volta ao lado de alguém de pé no início da wave seguinte.
- A partida termina quando todos os operadores caem; qualquer um pode recomeçar sem recarregar a página.
- Se um convidado sair (ou fechar a aba), a missão continua com quem ficou. Se o anfitrião sair, os convidados voltam para a tela de multijogador.

**Como funciona:**

- A partida é ponto a ponto via WebRTC, sem servidor de jogo.
- O código de conexão (formato SFP2) guarda só o que muda entre conexões: credenciais ICE, impressão digital do certificado DTLS, papel DTLS e endereços de rede, em binário. O outro navegador remonta a descrição de sessão (SDP) a partir disso.
- O código de sala curto usa o [ntfy.sh](https://ntfy.sh), um serviço público e gratuito de mensagens, apenas para repassar o convite e a resposta, com `fetch` e `EventSource` nativos. Depois de conectados, o serviço não participa mais. A conexão manual funciona sem ele.
- A sala é uma estrela: o anfitrião tem uma conexão com cada convidado e sempre deixa um convite aberto para o próximo (um de cada vez, com um código novo a cada entrada).
- O anfitrião é a autoridade: simula inimigos, combate e habilidades de todos os operadores e envia a cada convidado o estado do jogo (30 vezes por segundo com um convidado, 20 com mais), num canal que aceita descartar pacotes atrasados. A parte comum (operadores, placar, tanque) é igual para todos; cada um recebe também a própria época, as próprias cartas e os inimigos perto dele.
- O convidado envia suas teclas, a mira e a própria posição num canal confiável. Ele prevê o próprio movimento para o controle responder na hora; quando uma habilidade move o operador no anfitrião (teleporte, investida), um contador de "época" faz o convidado adotar a posição do anfitrião.
- Para atravessar redes diferentes é usado um servidor STUN público. Em redes muito restritivas (algumas redes corporativas ou móveis) a conexão direta pode falhar, porque não há servidor de retransmissão (TURN).
- A simulação para quando a aba do anfitrião fica em segundo plano, porque o navegador pausa o `requestAnimationFrame`.

## Movimento e habilidades

- **Mira:** por padrão é automática: a arma mira e atira sozinha no inimigo mais próximo (o que estiver sob o cursor tem prioridade). Em Configurações → Mira da arma dá para trocar para "Cursor": a arma aponta exatamente para o mouse e só atira em inimigos nessa direção, com um ajuste leve de alguns graus. O cursor vira uma mira em pixel sobre o jogo e o botão direito não abre o menu do navegador.
- **Experiência:** inimigos derrotados soltam cristais em pixel art que giram e flutuam; a cor e o tamanho mostram quanto valem (ciano, verde, dourado e violeta quando vários se juntam) e, puxados pelo ímã, deixam rastro. No topo da tela, um trilho em toda a largura mostra o progresso (dividido a cada 10 %, com o ganho recente em branco e pulsando perto do próximo nível) e um selo mostra o nível, quanto já tem e quanto falta. Ao subir de nível o trilho pisca, o selo pula e uma onda de luz sai do operador.
- **Movimento:** aceleração e frenagem curtas (~0,08 s), sem deslizar. Corpo e arma andam juntos: o operador sempre vira para onde mira, mesmo correndo, e ao andar para trás os passos tocam ao contrário. Só sem mira nenhuma (toque sem alvo) ele olha para onde anda. No co-op, a mira do convidado é aplicada na hora, sem esperar o anfitrião.
- **Animação:** os passos acompanham a velocidade real, há poeira nos pés ao correr e o golpe recebido dá um clarão branco curto.
- **Câmera:** adianta-se um pouco na direção do movimento e treme ao levar dano, nas explosões e nas habilidades fortes (Onda de Pulso, Laser Gigante, Aríete, Gravidade, Reservatório, Retrocesso, PEM, Invasão, Protocolo Fênix…). No co-op, cada um sente só o tremor das próprias habilidades. Desliga em Configurações → **Tremor de tela** (e também com "reduzir movimento").
- **Habilidades:** apertar a tecla até 0,35 s antes do fim da recarga guarda o comando, e a habilidade sai sozinha quando fica pronta. Os especialistas começam a partida com as habilidades prontas, como o Operador 01.
- **HUD de habilidades:** um bloco por tecla com o ícone próprio da habilidade (20 ícones em pixel art, um para cada habilidade de cada operador, na cor do tipo: mobilidade, ofensiva, defensiva, controle e ultimate), varredura da recarga com os segundos, cargas, barra do efeito em andamento, brilho quando fica pronta, clarão ao usar e tremor vermelho quando a tecla é apertada sem a habilidade disponível. Ao lado ficam arma, vida (com marcas por ponto até 20 de vida e, depois, a cada 10) e escudo. No celular, os botões de toque mostram os mesmos ícones e a mesma varredura de recarga.
- **Descrição ao passar o mouse:** com o cursor sobre um bloco aparece uma caixa com a tecla, o nome, o tipo, a descrição, os números da habilidade (o dano em destaque, já com o bônus dos aprimoramentos e o valor base) e o estado atual (pronta, em uso, recarga e cargas). Sobre o nome da arma aparecem o dano por disparo, o intervalo, o alcance e o nível de evolução.
- **Laser Gigante (ultimate do Operador 01):** segurar V carrega e soltar dispara. Um "soltou" antigo do V (de quando a tecla era apertada durante a recarga) ficava guardado e disparava a ultimate na hora, sem carregar, do segundo uso em diante; agora ele é descartado e a carga funciona toda vez.
- **Atributos e dano no estilo LoL (`attackDamageAt` em `src/core/Augments.js`):** cada operador tem o atributo **Dano**: 10 no nível 1, +15% da base a cada nível (nível 5 = 16, nível 10 = 23,5) e multiplicado pelos bônus de "todo dano" e pela poção de fúria. A arma atira uma fração dele (Fuzil de Pulso 10%, Canhão de Choque 30%, Rifle Gauss 40%, Emissor de Arco 10%, Lança-Nanitos 12%) e as habilidades somam **base + X% do Dano** (ex.: Onda de Pulso = 3 + 50% do Dano), vezes o **Poder de habilidade** dos aprimoramentos. A ficha mostra a fórmula ("3 (+50% Dano)") e a descrição no HUD mostra o valor atual. O antigo bônus fixo de +12% por wave saiu.
- **Painel de atributos:** no canto inferior esquerdo da partida, como no LoL: Dano, Poder de habilidade, cadência, crítico, recarga, velocidade, redução de dano e roubo de vida. O cursor em cima explica cada um. No co-op, os atributos de cada um vêm do anfitrião.
- **Desempenho:** a cor de cada operador é aplicada uma vez numa cópia da folha de sprites, em vez de um filtro a cada quadro (que derrubava o jogo para ~10 FPS com Vanguarda, Espectro e Arquiteto em máquinas sem aceleração).

## Operadores

O Operador 01 começa liberado; os outros saem derrotando um inimigo pela primeira vez no solo (Spitter → Vanguarda, Crawler → Espectro, Bloater → Arquiteto, **chefe → Égide**). No online todos ficam liberados.

### Habilidades com variações (loadout)

Antes da partida o jogador escolhe a build: cada tecla (Q Z X C V) tem três variações e vale uma por tecla. A escolha fica na tela do operador (os detalhes aparecem ao passar o mouse) e no lobby online (cada jogador escolhe a sua; o anfitrião recebe e simula). Ela fica salva no perfil, por operador, num código de cinco dígitos (`src/data/loadouts.js`), e a partida salva em "Continuar" guarda a build usada. O HUD mostra o ícone, o nome curto e a descrição da variação escolhida.

Todos os cinco operadores têm três variações em todas as teclas (a primeira é a habilidade original). Todo operador tem pelo menos um dash ou salto no Q, e cada um faz uma coisa diferente. **Operador 01:**

| Tecla | Variação | O que faz |
| --- | --- | --- |
| Q | Salto de Fenda | Teletransporte até a mira atravessando paredes, rastro de 2 (+30% Dano)/s e estalo de 2 (+20% Dano) na chegada; 2 cargas |
| Q | Investida de Pulso | Dash de 230 até a mira (para nas paredes), invulnerável por 0,25 s; 4 (+40% Dano) e atordoa quem atravessa; cada inimigo atingido devolve 0,5 s da recarga (5 s) |
| Q | Recuo Tático | Salta 170 para longe da mira e deixa uma carga que explode em 0,4 s: 5 (+50% Dano), atordoa 0,8 s; tiros críticos por 2,5 s |
| Z | Onda de Pulso | Explosão em volta: 3 (+50% Dano), atordoa 0,4 s e empurra |
| Z | Disparo de Choque | Onda em linha até a mira (420): 4 (+70% Dano), empurra longe e deixa 40% mais lento |
| Z | Pulso Magnético | Puxa os inimigos em volta (raio 240), 2 (+30% Dano) e marca: +25% de dano recebido por 4 s |
| X | Sobrecarga | Arma 2× mais rápida e +20% de velocidade por 8 s |
| X | Barreira de Fase | Escudo de 8 (+80% Dano) por 5 s; quando acaba ou quebra, explode: 3 (+40% Dano) e empurra |
| X | Munição Explosiva | Por 7 s, cada acerto da arma explode em volta do alvo: 1 (+15% Dano) |
| C | Drone Sentinela | Até 3 drones por 10 s, 1,5 (+25% Dano) por tiro |
| C | Enxame Kamikaze | 5 micro-drones caçam os inimigos mais próximos e explodem: 3 (+35% Dano) cada |
| C | Drone Guardião | Por 12 s, destrói projéteis perto de você, dá escudo a cada 2 s e dá choque no inimigo mais próximo |
| V | Laser Gigante | Segura para carregar: 8 (+120% Dano) + 4 (+60% Dano) por segundo; carga alta dá o bônus vermelho/verde |
| V | Holograma de Combate | Cópia sua por 12 s que atira, atrai os inimigos em volta e explode no fim: 6 (+80% Dano) |
| V | Modo Overdrive | 10 s com Q Z X C recarregando 3× mais rápido, +40% de cadência, +25% de velocidade e um mini-pulso a cada habilidade |

**Vanguarda:**

| Tecla | Variações novas |
| --- | --- |
| Q | **Salto Sísmico**: salta até a mira e cai com um tremor que fere, atordoa e empurra. **Gancho de Corrente**: puxa você até o primeiro inimigo no caminho (ou até onde a corrente parou), com dano e atordoamento |
| Z | **Domo Protetor**: cúpula que apaga projéteis e reduz em 40% o dano de quem está dentro. **Fissura Sísmica**: racha o chão em linha, atordoa e deixa uma fenda que deixa lento |
| X | **Grito de Guerra**: provoca os inimigos em volta e dá escudo por inimigo provocado. **Correntes**: prende até 4 inimigos a você, com dano e um choque no fim |
| C | **Placas de Titânio**: escudo, imunidade a empurrões, +15% de velocidade e −20% de dano. **Bandeira de Comando**: área que dá escudo aos aliados e deixa os inimigos lentos |
| V | **Terremoto**: tremores por 4 s em volta e um abalo final. **Colosso**: 10 s com metade do dano recebido, arma com dano dobrado e dano a quem encostar |

**Espectro:**

| Tecla | Variações novas |
| --- | --- |
| Q | **Rolamento**: rola na direção do movimento, invulnerável, e os tiros seguintes saem críticos. **Véu de Sombra**: some por 3 s, os inimigos perdem você e o primeiro tiro ao reaparecer causa o dobro |
| Z | **Tiro Perfurante**: tiro carregado em linha que atravessa tudo. **Cerca de Laser**: cerca de você até a mira que fere e deixa lento |
| X | **Rajada Tripla**: 2 tiros extras por disparo por 6 s. **Olho de Águia**: +40% de alcance e de chance de crítico por 8 s |
| C | **Ninho de Atirador**: dentro dele a arma causa +60% de dano e alcança mais. **Fumaça Prismática**: nuvem que deixa lento, fere e apaga projéteis |
| V | **Chuva de Precisão**: 8 tiros nos inimigos com mais vida. **Bala Fantasma**: tiro gigante que atravessa o mapa e elimina quem ficar com pouca vida |

**Arquiteto:**

| Tecla | Variações novas |
| --- | --- |
| Q | **Baliza de Retorno**: marca um ponto e, no segundo toque, volta para ele com um choque. **Arrasto Magnético**: dash que arrasta junto os inimigos perto do caminho |
| Z | **Campo de Contenção**: quem está dentro não sai e leva dano. **Descarga em Cadeia**: raio que salta entre até 6 inimigos e atordoa |
| X | **Gerador de Escudo**: escudo por segundo para quem está perto e bloqueio de projéteis. **Overclock**: +50% de dano da arma e recargas 50% mais rápidas por 8 s |
| C | **Torre Tesla**: choque em até 3 inimigos de tempos em tempos. **Torre Lança-Chamas**: queima tudo em volta |
| V | **Fortaleza Automática**: 4 torretas de uma vez. **Pulso Global**: EMP gigante que atordoa tudo e zera as recargas de Q, Z, X e C |

**Égide:**

| Tecla | Variações novas |
| --- | --- |
| Q | **Corrida de Resgate**: dash que cura e dá escudo a você e aos aliados no caminho e afasta os inimigos. **Passo Protetor**: salta e deixa uma nuvem que cura |
| Z | **Dardo Curativo**: dardo que cura o aliado atingido ou fere e deixa lento um inimigo. **Escudo Bolha**: escudo temporário para você e os aliados em volta |
| X | **Raio de Vida**: raio que cura o aliado mais ferido (ou drena um inimigo). **Santuário**: círculo com metade do dano recebido que empurra os inimigos para fora |
| C | **Drone Médico**: drone que cura quem estiver mais ferido a cada segundo. **Cápsulas de Cura**: 3 cápsulas que curam quem passar por cima |
| V | **Avatar da Égide**: regeneração e −30% de dano recebido para o grupo, e a arma cura o dobro. **Julgamento Solar**: feixe de luz que queima inimigos e cura aliados |

As variações dos especialistas ficam em `src/core/VariantKit.js` (o loadout escolhe se a tecla usa a habilidade original ou a variação), com textos e números em `src/data/operators.js` e ícones em `src/ui/abilityIcons.js`.

Os danos dos outros operadores também passaram para o formato base + % do Dano (por exemplo, Aríete 3 (+50% Dano), Protocolo Fênix 10 (+150% Dano)), com os mesmos valores do nível 1.

Melhorias anteriores nas habilidades:

- **Vanguarda:** Aríete atordoa 0,6 s; a Muralha fere quem encosta; a Gravidade termina numa detonação; a Ancoragem solta pulsos que ferem em volta a cada segundo; o Reservatório explode com mais força.
- **Espectro:** a Marca também deixa o alvo mais lento; Foco absoluto desacelera mais; o farol cobre uma área maior; o Retrocesso causa mais dano; o chamariz explode quando acaba.
- **Arquiteto:** a Troca fere e atordoa quem está no ponto de chegada; PEM e rede de arcos mais fortes; torreta dura 18 s; a Invasão segura o chefe por 4 s.

### Égide (Suporte / Cura)

Operadora de suporte, verde-lima, feita para o co-op (no solo, as curas valem para ela mesma). Vida 10, velocidade 240, +20 de escudo por wave.

| Tecla | Habilidade | Efeito |
| --- | --- | --- |
| Arma | Lança-Nanitos | 1,2 de dano a cada 0,9 s, alcance 300; cada acerto cura 1,5% da vida de quem estiver mais ferido num raio de 260 (você ou um aliado) |
| **Q** | Salto de Socorro | Salta até 200 na direção da mira; se houver aliado perto do ponto, pousa ao lado dele. Os dois ganham 15 de escudo. Recarga 7 s |
| **Z** | Pulso Restaurador | Cura 25% da vida de todos num raio de 230, causa 6 de dano e empurra os inimigos. Recarga 12 s |
| **X** | Campo de Estase | Campo de raio 130 na mira por 5 s: inimigos 60% mais lentos e 3 de dano/s; aliados dentro regeneram 3% da vida por segundo. Recarga 16 s |
| **C** | Injeção Adrenal | Pressa (+40% de velocidade e +30% de cadência) por 6 s e 10 de escudo para todos num raio de 260. Recarga 18 s |
| **V** | Protocolo Fênix | Levanta na hora os aliados caídos ao lado dela (50% da vida e 2 s de proteção), cura por completo quem está de pé e solta uma onda de 25 de dano que empurra (raio 260). Recarga 80 s |
| Passiva | Triagem | Curas em quem está abaixo de 35% da vida são 50% mais fortes |
| Passiva | Autorreparo | Depois de 4 s sem levar dano, regenera 1,5% da vida por segundo |

No co-op, as curas, o escudo e a Pressa valem para os aliados; o anfitrião aplica tudo e manda ao convidado, que vê a vida subir e, no Fênix, volta a jogar ao lado da Égide. A Pressa da Injeção Adrenal não conta como poção coletada.

## Música e sons

Todo o áudio é gerado em tempo real com a Web Audio API, sem arquivos de som e sem bibliotecas, imitando o chip de som dos consoles de 8 bits: duas ondas de pulso (12,5 %, 25 % e 50 %), triângulo em degraus para o baixo e ruído para a bateria.

- **Trilha (10 músicas originais):** "Queda Estelar" (abertura), "Estação Orbital" (menus), uma por mapa ("Protocolo de Contenção", "Mar da Tranquilidade", "Bosque de Luz", "Coração da Forja", "Zero Absoluto", "Sucata Estelar"), "Colosso" (enquanto um chefe está vivo) e "Sinal Perdido" (derrota). As músicas ficam em `src/audio/tracks.js` como acordes e melodias em texto; o sequenciador (`MusicPlayer.js`) gera baixo, arpejos e bateria a partir de estilos prontos.
- **Abertura:** os navegadores só liberam som depois de um gesto, então a tela de abertura pede "Clique ou aperte qualquer tecla para começar"; o tema de abertura toca enquanto a barra de carga enche e termina já no menu, antes da música do menu entrar.
- **Efeitos:** passar o mouse e clicar em qualquer botão, voltar, escolher, ligar opções, item bloqueado; tiros (um timbre por arma), acertos, abates, XP, subir de nível, escolher e sortear aprimoramentos, usar habilidade (som pelo tipo), habilidade pronta ou indisponível, dano, escudo, waves, alarme de chefe, derrota e revive. No co-op os sons do convidado saem do estado recebido do anfitrião.
- **Volumes:** em Configurações → Áudio há controles de volume geral, música e efeitos (0 a 100 %), salvos no navegador.

## Celular e tablet

Em telas de toque o jogo mostra controles na própria área de jogo (`src/ui/TouchControls.js` e `styles/touch.css`):

- **Joystick virtual** na metade esquerda: encosta o dedo em qualquer ponto para andar nas 8 direções. A direção do joystick também vira a mira das habilidades (fenda, investida etc.).
- **Botões Q, Z, X, C e V** à direita, com o nome e a recarga de cada habilidade. O V pode ser segurado, como no teclado.
- A partida ocupa a tela inteira; na vertical aparece um aviso para girar o aparelho.

Os controles apertam "teclas virtuais" na mesma entrada do teclado, então funcionam no solo e no multijogador online (celular com computador). Em aparelhos híbridos, tocar na tela liga os controles e usar o teclado desliga.

## Aprimoramentos

A cada nível a partida pausa e aparecem **3 cartas de aprimoramento** para escolher (clique, toque ou teclas **1**, **2** e **3**). A ideia vem dos aumentos do modo Arena e de jogos de sobrevivência por ondas (`src/core/Augments.js`, `src/ui/AugmentPicker.js`).

- **Raridades:** Prata, Ouro, Prismático, **Estelar** (a mais forte, com céu estrelado na carta) e a carta especial de **Evolução da Arma**. Cartas raras são raras de verdade: Ouro começa em 12% (até 30%), Prismático em 1% (até 9%) e Estelar só aparece depois do nível 10 (até 2,5%). Garantidas: uma Prismática a cada 10 níveis e uma Estelar a cada 20 níveis. Se a raridade sorteada já acabou, a carta desce para a próxima (Estelar → Prismático → Ouro → Prata).
- **Rerrolar:** troca as cartas (tecla **R**). Começa com 3 rerrolagens; o Trevo Quântico dá mais (até 5).
- **Vida por nível:** cada nível dá **+10 de vida máxima**, que já chega cheia (10 no nível 1, 100 no nível 10). No co-op o nível é de cada jogador.
- **Tempo para escolher:** 20 s, com uma barra que esvazia e fica vermelha nos últimos 5 s; depois disso uma das cartas é escolhida ao acaso.
- **Aprimoramentos de vida:**

| Aprimoramento | Raridade | Tipo | Efeito |
| --- | --- | --- | --- |
| Placas Reforçadas | Prata | Vida fixa | +10 de vida máxima e cura 10 (até 5 níveis) |
| Kit Médico | Prata | Cura imediata | Cura 35% da vida e +5 de vida máxima (até 3) |
| Nanorreparo | Prata | Regeneração | 0,5% da vida máxima por segundo por nível |
| Sifão Vital | Ouro | Cura por abate | 1 de vida por abate por nível |
| Sangue Titânico | Ouro | Troca | +30 de vida máxima, −6% de velocidade (até 2) |
| Coração Reserva | Ouro | Emergência | Abaixo de 30% da vida, cura 40% de uma vez (a cada 40 s) |
| Medula Regenerativa | Ouro | Repouso | Depois de 3 s sem dano, regenera 3% (5% no nível 2) por segundo |
| Núcleo Colossal | Prismático | Vida + regeneração | +40 de vida máxima e 1% por segundo |
| Hipertrofia Estelar | Prismático | Crescimento | +25% de vida máxima e +0,5 por abate, para sempre (até +80) |
| Coração Estelar | Prismático | Por wave | +30 de vida máxima e vida cheia a cada wave |
| Avatar Imortal | Estelar | Tudo junto | +60 de vida máxima, −25% de dano e 2% por segundo |
- **Motorista de Tanque (Prata, VEÍCULO):** libera o M3A3 Bradley estacionado no mapa (veja acima, em Fluxo atual).
- **Reparador de Máquinas (Ouro, VEÍCULO):** o único jeito de consertar o Bradley: a pé, encostado nele, conserta 4% da blindagem por segundo; dirigindo, libera o Reparo de Campo (**C**). No co-op, quem tem a carta pode consertar o tanque enquanto outro dirige.
- **Acúmulo:** a maioria pode ser escolhida mais de uma vez; a carta mostra o nível que vai ganhar e o total somado.
- **Sinergias:** cada carta pertence a um ou mais elementos. Juntar cartas diferentes do mesmo elemento ativa bônus extras, mostrados na própria carta ("FOGO 2/2 — ativa…") e na faixa de sinergias:

| Sinergia | Bônus |
| --- | --- |
| Fogo | 2: +25% de dano de fogo e explosões · 4: +35% de raio e queimaduras 50% mais fortes |
| Gelo | 2: lentidão 15% mais forte · 4: inimigos lentos recebem +25% de dano |
| Elétrico | 2: raios atingem +1 alvo · 4: raios +50% de dano e atordoam |
| Sangue | 2: +5% de roubo de vida · 4: roubo de vida dobra com menos de 50% de vida |
| Precisão | 2: +10% de crítico · 4: críticos causam +75% de dano |
| Matilha | 2: pets +30% de dano · 3: pets atacam 30% mais rápido · 5: todos os pets +1 nível |
| Bastião | 2: −10% de dano recebido · 4: +25 de escudo por wave |
| Agilidade | 2: +8% de velocidade · 4: +20% de cadência enquanto se move |
| Praga | 2: infecção dura 50% mais · 3: infectados recebem +20% de dano |

- **Combos:** cartas que só aparecem quando você já tem outra, e têm prioridade de aparecer quando liberadas: Tempestade Elétrica (Bobina de Tesla), Chão em Chamas (Combustão), Eco Crítico (Disparo Eco + Ponto Fraco), Carapaça Reativa (Gerador de Escudo), Ímã Total (Ímã de Dados), Lâminas Sanguinárias (Lâminas Orbitais), Chuva Torrencial (Chuva de Meteoros), Pandemia (Nanovírus), Alfa da Matilha (2 pets) e Treinador de Campo (qualquer pet).

| Raridade | Aprimoramentos |
| --- | --- |
| Prata | Calibre Pesado, Gatilho Sensível, Botas Propulsoras, Placas Reforçadas, Ímã de Dados, Resfriador Criogênico, Mira Telemétrica, Nanorreparo, Análise de Campo, Amplificador, Olho de Águia, Adrenalina, Coletor Vital, Trevo Quântico, Treinador de Campo*, Ímã Total* e os dispositivos Campo de Pulso e Mina de Proximidade |
| Ouro | Ponto Fraco, Sifão Vital, **Vampirismo** (roubo de vida), Disparo Eco, Blindagem Titânica, Executor, Caçador de Gigantes, Combustão, Bobina de Tesla, Gerador de Escudo, Munição Perfurante, Munição Incendiária, Munição Criogênica, Arco Condutor, Carapaça de Espinhos, **Disparo Múltiplo**, **Campo Radiante**, **Frenesi**, **Gatilho de Arco**, **Gatilho de Estilhaços**, **Gatilho de Marca**, **Gatilho de Ritmo**, **Nanovírus**, Tempestade Elétrica*, Chão em Chamas*, Eco Crítico*, Carapaça Reativa*, os pets Drone Sentinela, Faro, Drone Médico, Espírito Gélido e Enxame de Nanobots e os dispositivos Granada de Gravidade, Chuva Orbital, Onda de Choque, Laser Contínuo, Arco Elétrico, Lâmina de Plasma, Torreta Portátil e Drone de Reparo |
| Prismático | Anjo da Guarda, Lâminas Orbitais, Sobrecarga Infinita, Fúria Berserker, Núcleo Colossal, Chuva de Meteoros, **Pacto de Sangue** (roubo de vida + escudo), Nevasca, **Supernova**, **Chuva Estelar**, **Singularidade**, **Coração Estelar**, **Exército Reanimado**, **Pandemia***, Alfa da Matilha*, Lâminas Sanguinárias*, Chuva Torrencial* e os pets Dragãozinho de Plasma e Golias |
| Estelar | **Arsenal Estelar**, **Avatar Imortal**, **Cataclismo**, **Eclipse** |

\* combo (exige outra carta).

Inspirados no **Bioprototype** (órgãos ligados em "SE isso, ENTÃO aquilo", vírus que se espalha e exército de carne), com ideias e nomes próprios do Starfall:

| Aprimoramento | Raridade | Efeito |
| --- | --- | --- |
| Gatilho de Arco | Ouro | SE a arma der crítico, ENTÃO um arco salta para 3 inimigos (5 no nível 2) com 60% do dano |
| Gatilho de Estilhaços | Ouro | SE você abater um inimigo, ENTÃO ele solta 4 estilhaços (6 no nível 2) que atravessam 2 inimigos; estilhaço que abate não solta outros |
| Gatilho de Marca | Ouro | SE for o primeiro acerto num inimigo, ENTÃO ele recebe +35% de dano por 4 s |
| Gatilho de Ritmo | Ouro | A cada 8 disparos (6 no nível 2), 8 estilhaços (10) saem em volta de você |
| Nanovírus | Ouro | Acertos da arma infectam (2 de dano por segundo por nível, 4 s); quando um infectado cai, a infecção pula para 2 vizinhos |
| Pandemia | Prismático (combo do Nanovírus) | Infecção com o dobro de dano, pula para 4 vizinhos e o infectado estoura em esporos |
| Exército Reanimado | Prismático | 12% de chance de o inimigo abatido voltar como aliado por 10 s (até 8 ao mesmo tempo); não dá experiência |

Nova sinergia **Praga** (Nanovírus, Pandemia, Exército Reanimado e Enxame de Nanobots): 2 cartas, infecção dura 50% mais; 3 cartas, infectados recebem +20% de dano.

Aprimoramentos feitos para enfrentar as hordas:

| Aprimoramento | Raridade | Efeito |
| --- | --- | --- |
| Disparo Múltiplo | Ouro | A arma também dispara em +1 inimigo próximo (75% do dano); até 2 níveis |
| Campo Radiante | Ouro | Aura que queima quem encosta: 3 de dano por segundo por nível num raio de 110 |
| Frenesi | Ouro | Cada abate dá +5% de cadência por 4 s, acumulando até +50% (dobra no nível 2) |
| Supernova | Prismático | A cada 25 abates, explosão enorme ao redor (raio 260) que fere e empurra |
| Chuva Estelar | Prismático | A cada 4 s, 5 estrelas caem sobre inimigos perto de você |
| Singularidade | Prismático | A cada 9 s, um buraco negro abre no maior grupo próximo: puxa, fere e implode |
| Coração Estelar | Prismático | +6 de vida máxima e vida cheia no começo de cada wave |
| Arsenal Estelar | Estelar | +50% de dano, +40% de cadência e +1 alvo por disparo |
| Avatar Imortal | Estelar | +10 de vida máxima, −25% de dano recebido e regenera 1 de vida a cada 2 s |
| Cataclismo | Estelar | A cada 10 s, 14 meteoros caem sobre os inimigos em toda a tela |
| Eclipse | Estelar | Habilidades recarregam 60% mais rápido e causam +60% de dano |

### Dispositivos de combate

Aprimoramentos com a tag **DISPOSITIVO** (`src/core/Gadgets.js`): agem sozinhos ao lado da arma, cada um no seu tempo, com até 3 níveis. O dano segue o Poder de habilidade (Amplificador, Eclipse) e cresce com a wave, como os outros aprimoramentos de área. No co-op o anfitrião simula e todo mundo vê poços, marcas, torretas, minas, feixes, cortes e o drone.

| Dispositivo | Raridade | Efeito | Nível 3 |
| --- | --- | --- | --- |
| Campo de Pulso | Prata | A cada 1,5 s, um pulso elétrico em volta fere e afasta os inimigos (raio 120, +15 por nível) | 5 de dano por pulso, raio 150 |
| Mina de Proximidade | Prata | Andando, solta minas (até 4, +2 por nível) que explodem quando um inimigo chega perto | Estilhaços ferem mais longe |
| Granada de Gravidade | Ouro | A cada 6 s, uma granada no maior grupo abre um poço que puxa para o centro e fere | O poço implode no fim |
| Chuva Orbital | Ouro | A cada 5 s, marca 3 áreas nos inimigos (+1 por nível) e o bombardeio cai 0,8 s depois | 5 bombardeios |
| Onda de Choque | Ouro | A cada 5 s (−0,5 s por nível), onda em volta que fere e empurra para longe | Atordoa por 0,4 s |
| Laser Contínuo | Ouro | Feixe ligado no inimigo mais próximo: 3 de dano por segundo (+2 por nível) | Atravessa todos na linha |
| Arco Elétrico | Ouro | A cada 2,5 s, um raio salta por 4 inimigos (+1 por nível) | Atordoa a cada salto |
| Lâmina de Plasma | Ouro | A cada 2,2 s, corte em arco de 140° nos inimigos perto | Corta na frente e atrás |
| Torreta Portátil | Ouro | A cada 10 s, monta uma torreta que atira sozinha por 8 s (até 2 no nível 2) | Cada torreta atira em 2 alvos |
| Drone de Reparo | Ouro | Drone que cura 3% da vida (+1% por nível) de quem estiver mais ferido por perto a cada 4 s | Também dá 4 de escudo |

### Pets

Cartas de pet dão um companheiro que luta ao seu lado (`src/core/Pets.js`). Escolher o mesmo pet de novo sobe o nível dele (até 3; até 4 com Alfa da Matilha ou a sinergia Matilha completa), e no nível 3 ele ganha um extra.

| Pet | O que faz |
| --- | --- |
| Drone Sentinela | Voa com você e atira laser no inimigo mais próximo; no nível 3, em dois |
| Faro, o Cão Robô | Corre até os inimigos e morde; no nível 3 a mordida atordoa |
| Drone Médico | Cura 1 de vida a cada poucos segundos; a partir do nível 2 também dá escudo |
| Espírito Gélido | Deixa lentos os inimigos perto de você e atira estilhaços de gelo |
| Enxame de Nanobots | Gruda no inimigo mais próximo e o desmonta aos poucos |
| Dragãozinho de Plasma | Cospe fogo em cone e deixa os inimigos queimando |
| Golias, o Mini-Mech | Provoca os inimigos para atacarem ele e esmaga quem chega perto |

### Evolução da arma

A carta **Evolução da Arma** melhora a arma em uso em até **10 níveis** (aparece com frequência e é garantida se passar duas escolhas sem aparecer). Cada arma ganha bônus diferentes, e nos níveis 5 e 10 ela evolui: muda o nome, o visual dos disparos e o jeito de atirar (`src/core/WeaponEvolution.js`). O nível pertence ao operador, não à arma: trocar de arma depois de um chefe mantém o nível.

| Arma inicial | Nível 5 | Nível 10 | Outros níveis |
| --- | --- | --- | --- |
| Fuzil de Pulso | **Fuzil de Pulso Duplo**: 2 projéteis em leque | **Canhão Estelar**: 3 projéteis e uma estrela que explode a cada 4 disparos | dano, cadência, projéteis maiores e perfurantes, alcance, ricochete |
| Canhão de Choque | **Canhão Sísmico**: cone de 90° | **Martelo Tectônico**: também solta uma onda ao redor | dano, alcance, cadência, empurrão com atordoamento, lentidão |
| Rifle Gauss | **Rifle de Trilho**: atravessa todos os inimigos | **Lança do Vazio**: 2 trilhos paralelos que marcam os alvos (+30% de dano recebido) | dano, perfuração, cadência, crítico, abates reduzem a recarga, críticos 3× |
| Emissor de Arco | **Arco Bifurcado**: começa em 2 alvos | **Tempestade de Arco**: começa em 3 alvos e salta sem perder dano | dano, saltos, cadência, menos perda por salto, inimigos eletrizados |
| Lança-Nanitos | **Lança-Nanitos Duplo**: 2 dardos lado a lado | **Enxame Restaurador**: 3 dardos em leque e a cura por acerto dobra | dano, cadência, +50% de cura por acerto, perfuração, alcance, ricochete |

No co-op cada operador escolhe os próprios aprimoramentos quando sobe de nível, sem parar a partida dos outros (veja Multijogador online). Na partida salva, os aprimoramentos (inclusive pets, evolução e a arma escolhida) voltam junto.

### Armas novas (escolha depois de um chefe)

Cada chefe derrotado abre, para cada jogador, uma escolha de **5 cartas** (`src/data/weapons.js`): a primeira evolui a arma atual (+1 nível) e as outras 4 são armas novas sorteadas, só armas. Trocar de arma mantém o nível de evolução (com a arma no nível 10, a carta de evolução vira mais uma arma). A escolha usa o mesmo relógio de 20 s e a mesma rerrolagem das cartas de nível, e o chefe não dá nível extra. As armas seguem o Dano do operador (X% do Dano) e todos os aprimoramentos de arma (cadência, alcance, crítico, Disparo Múltiplo…).

Cada arma nova tem o próprio desenho em pixel art na mão do operador e na carta (`src/core/weaponSprites.js`), o próprio projétil, efeito e som:

| Arma | Como atira | Desenho | Nível 5 | Nível 10 |
| --- | --- | --- | --- | --- |
| Escopeta de Plasma | Leque de 6 bolas de plasma que empurram; de perto acertam mais | Cano duplo com bobinas rosa e bomba | **Escopeta Trovão**: +2 bolas que atravessam | **Aniquiladora**: cada bola explode ao acertar |
| Metralhadora Rotativa | Os canos aceleram enquanto atira, até 10 tiros/s | 6 canos que giram de verdade e esquentam | **Ceifadora Dupla**: 2 balas por tiro | **Tempestade de Aço**: gira no máximo na hora e ricocheteia |
| Lança-Foguetes | Foguete que acelera, segue o alvo de leve e explode em área | Tubo verde-oliva com mira e faixa de aviso | **Lança-Foguetes Duplo**: 2 foguetes | **Enxame de Mísseis**: 4 foguetes em alvos diferentes |
| Rifle de Precisão | Mira laser no inimigo mais forte e tiro instantâneo que atravessa 2 | Cano longo, luneta com reflexo vermelho e bipé | **Rifle Antimaterial**: críticos 3× | **Olho do Falcão**: atravessa todos e marca (+30% de dano) |
| Lança-Chamas | Jato contínuo em cone que queima | Tanque de combustível, mangueira e chama-piloto | **Chama Azul**: fogo azul mais forte | **Inferno**: deixa poças de fogo |
| Lançador de Discos | Serra que ricocheteia em 3 inimigos e volta cortando | Lançador com a serra carregada girando em cima | **Discos Gêmeos**: 2 discos | **Tempestade de Lâminas**: 3 discos maiores |
| Pistolas Gêmeas | Tiros alternados; a segunda pistola mira em outro inimigo | Duas pistolas douradas, uma em cada mão | **Pistolas Fantasmas**: as duas atiram juntas | **Duelista Estelar**: roda de 8 balas a cada 8 tiros |
| Canhão Criogênico | Esfera de gelo lenta que deixa lento e se estilhaça em 5 lascas | Bobinas de gelo e a esfera se formando na boca | **Canhão Glacial**: congela o alvo | **Zero Absoluto**: atravessa e as lascas congelam |
| Besta de Pulso | Virote que crava no inimigo (ou no chão) e explode depois | Besta com braços de energia e a corda que volta | **Besta de Repetição**: 3 virotes | **Besta Supernova**: explosões extras em volta |
| Arpão Magnético | Atravessa 3 inimigos e arrasta todos ao recolher a corrente | Ímã em U vermelho, carretel e o arpão na arma | **Arpão Duplo**: 2 arpões | **Ímã Colossal**: pulso magnético ao recolher |

A Lança-Nanitos só cura com ela mesma: se a Égide trocar de arma, a cura por acerto vai embora. No co-op todo mundo vê a arma dos outros (desenho na mão, projéteis, explosões, mira laser e a corrente do arpão), e a troca de arma vale para os sons.

## Configurações

A tela **Configurações** do menu inicial guarda as preferências no navegador (`localStorage`, chave `starfall-protocol:settings`), então elas continuam valendo depois de recarregar a página. Durante a partida, o menu de pausa tem o botão **Configurações**, que abre a mesma lista ali dentro (funciona em tela cheia; Esc volta para a pausa, e tela cheia e apagar progresso ficam só no menu):

- **Interface:** reduzir movimento, tela cheia e **tremor de tela** (ligado por padrão; desligado, a câmera não treme em golpes, explosões e habilidades).
- **Vídeo:** qualidade gráfica (a baixa desliga luzes, sombras, holofotes, poeira e vinheta dos mapas em pixel art) e contador de FPS.
- **Combate e HUD:** números de dano, quando exibir a vida dos inimigos (ao sofrer dano, sempre ou nunca), minimapa, seta do aliado e etiquetas "VOCÊ"/"ALIADO" no co-op.
- **Teclas:** cada habilidade (Q, Z, X, C, V) e o "dirigir o Bradley" (F) pode ir para qualquer tecla ou para os botões do meio, direito e laterais do mouse: clique na ação e aperte a tecla nova (Esc cancela). Se a tecla já era de outra ação, as duas trocam. Movimento (WASD e setas), Esc, P e Tab ficam fixos. O HUD, a ficha do operador, o rodapé da partida e o aviso do tanque mostram a tecla escolhida, com o nome real da tecla no layout do teclado (Chrome e Edge). O jogo continua tratando as ações pelos códigos padrão: só o `Input` traduz a tecla física (`src/core/keybinds.js`), então toque, co-op e habilidades não mudam.
- **Dados:** restaurar os padrões (inclusive as teclas) e apagar o progresso solo (pede um segundo clique para confirmar).

O código fica em `src/core/Settings.js` (valores, validação e salvamento), `src/core/keybinds.js` (teclas), `src/ui/SettingsScreen.js` (liga a tela aos valores) e `src/ui/PauseMenu.js` (configurações dentro da pausa).

## Mapas

### Setor de Contenção

Primeiro mapa com cenário completo em pixel art própria, no lugar das formas geométricas. Hoje os seis mapas têm cenário próprio.

- **Planta:** avenidas em cruz com faixa central, praça com heliponto no centro (área livre onde os operadores começam), passarela de grade e faixa de perigo no perímetro, e passarelas de serviço ligando cada complexo às avenidas.
- **Zonas:** Laboratórios (NO), Hangar e garagem (NE), Comando (SO) e Quarentena cercada (SE). Nos mapas maiores aparecem postos avançados: posto de controle, depósito, posto de comunicação, cela de contenção e pátio de veículos.
- **Ambiente:** sombras projetadas, refletores com falhas, sirenes piscando, cápsulas que pulsam, holofotes varrendo o pátio a partir das torres, vinheta nas bordas e manchas, rachaduras e marcas de pneu no piso.
- **Determinístico:** a planta é gerada a partir do tamanho do mapa, então anfitrião e convidado veem o mesmo cenário.
- **Colisão e cobertura:** prédios, veículos, cercas e objetos são sólidos. Operadores e inimigos deslizam ao longo das paredes. Os inimigos contornam as estruturas seguindo um mapa de rotas (busca em largura numa grade de 32 unidades, recalculada 4 vezes por segundo a partir dos operadores). As estruturas bloqueiam a linha de visão: armas só miram em quem está à vista, projéteis dos dois lados param nas paredes, e Spitters e o chefe se aproximam em vez de atacar através de prédios. As habilidades continuam atravessando estruturas.

### Ermos Lunares

Posto de mineração e pesquisa na superfície da Lua, com terreno orgânico em vez de grade.

- **Terreno:** regolito com mares de basalto escuro e planaltos claros gerados por ruído, transições pontilhadas pixel a pixel e uma serra rochosa irregular no perímetro.
- **Locais:** plataforma de pouso no centro (área de nascimento livre) com o módulo lunar ao lado; colônia de cúpulas geodésicas ligadas por túnel (NO); mineração com torre de perfuração, esteira, minério brilhante e caminhão (NE); fazenda solar com antena parabólica (SO); e uma nave destroçada sobre uma cratera de impacto (SE). Trilhas curvas de regolito compactado, com marcas de rover, ligam a plataforma a cada local.
- **Ambiente:** sol baixo com sombras mais longas e duras, crateras com sombra em crescente, cristais de minério pulsando, faróis âmbar, faíscas nos destroços e poeira flutuando em baixa gravidade.
- **Colisão:** rochas, prédios, veículos e destroços são sólidos; as crateras são atravessáveis.

### Floresta Bioluminescente

Mata alienígena à noite, iluminada pela própria vegetação.

- **Terreno:** musgo com charcos escuros e trechos de raízes, transições pixel a pixel e mata fechada no perímetro.
- **Locais:** clareira com plataforma de pedra rúnica e um altar de cristal no centro; acampamento da expedição com barracas, gerador e lanternas (NO); bosque de árvores gigantes e cogumelos luminosos (NE); ruínas antigas com arco e pilares rúnicos (SO); e um lago luminoso com vitórias-régias (SE). Trilhas de terra batida ligam a clareira a cada local.
- **Ambiente:** cogumelos, flores-bulbo e cristais pulsando em ciano, verde-água e magenta, anéis de fungos e esporos no chão, sombras curtas e suaves.
- **Colisão:** troncos, cogumelos gigantes, rochas, ruínas, barracas e lagos bloqueiam; copas ficam por cima do operador. O arco das ruínas pode ser atravessado.

### Forja Magmática

Complexo industrial construído sobre rocha vulcânica, iluminado pelo magma.

- **Terreno:** basalto em placas com campos de cinza e trechos rachados com magma nas frestas, e um paredão vulcânico no perímetro.
- **Locais:** plataforma de aço com faixas de perigo no centro; fundição com fornalha de tijolo refratário, cadinho derramando metal, prensa e lingotes incandescentes (NO); refinaria com tanques, torre de resfriamento, tubulações e respiros de vapor (NE); pedreira com pórtico amarelo, vagonetes e trilhos (SO); e uma caldeira com lago de magma e bombas de extração (SE). Caminhos de escória ligam o centro a cada setor.
- **Ambiente:** magma e brasas com luz tremulando, postes de sódio, chaminés com sinal vermelho, veios de lava e manchas de queimado no chão.
- **Colisão:** prédios, tanques, rochas e máquinas são sólidos, e os poços de magma não podem ser atravessados. Dá para passar por baixo do pórtico e do cadinho.

### Laboratório Criogênico

Setor de pesquisa tomado pelo gelo, com poucos pontos de calor.

- **Terreno:** neve azulada com ondulações do vento, placas de gelo negro, montes de neve fresca e um paredão de geleira no perímetro.
- **Locais:** plataforma de pouso com faixas de luz no centro; câmara de cápsulas criogênicas, algumas rompidas, com servidores e amostras (NO); núcleo criogênico com tanques de refrigerante (NE); comunicações com antena parabólica coberta de neve e mastro de radar (SO); e uma geleira com cristais de gelo, fenda e um veículo de neve abandonado (SE). Passarelas aquecidas ligam o centro a cada setor.
- **Ambiente:** neve caindo devagar, aquecedores âmbar, cristais e cápsulas brilhando em ciano, marcas de botas e de trenó.
- **Colisão:** módulos, cápsulas, tanques, cristais e rochas de gelo são sólidos, e as fendas no gelo não podem ser atravessadas.

### Cemitério Orbital

Asteroide onde naves destruídas e sucata foram largadas, sob o brilho violeta de uma nebulosa.

- **Terreno:** rocha cinza-violeta com campos de cascalho metálico, placas de casco enterradas e uma muralha de sucata no perímetro.
- **Locais:** plataforma de resgate com balizas violetas no centro; pátio de sucata com contêineres empilhados, guindaste magnético e compactador (NO); uma fragata partida ao meio sobre uma cratera, com cabine e propulsor arrancados (NE); um reator exposto vazando energia, com células de combustível e um robô de carga desativado (SO); e um campo de satélites caídos ao redor de uma torre de retransmissão (SE). Vias de arrasto ligam o centro a cada área.
- **Ambiente:** energia violeta pulsando, crateras de impacto, fios e parafusos espalhados, marcas de arrasto, sinais piscando e poeira flutuando.
- **Colisão:** naves, contêineres, máquinas, pilhas de sucata e rochas são sólidos.

O gerador de planta compartilhado (`src/maps/siteLayout.js`) monta os mapas novos a partir de uma configuração: chão base, camadas de terreno, locais, trilhas, objetos espalhados, luzes e colisões.

### Profundidade

Nos mapas com cenário próprio, estruturas, inimigos e operadores são desenhados na ordem da posição no chão: quem está atrás de uma torre ou prédio fica escondido por ele, e o operador encoberto aparece como silhueta translúcida.

Os sprites são desenhados por código na **forja de sprites** (`tools/sprite-forge/`), também em JavaScript puro, com um arquivo por mapa (`containment.js`, `lunar.js`, `forest.js`, `magma.js`, `cryo.js`, `wreck.js`). Abra `tools/sprite-forge/index.html?map=forest` (ou `?map=lunar`, `?map=containment`…) pelo servidor local para ver os sprites e baixar o atlas, que fica em `assets/sprites/maps/<mapa>/`.

## Status

**Etapa 3 — Jogador:** movimentação top-down, operador em pixel art com 16 orientações com transição angular suave (aproveitando os oito eixos desenhados na spritesheet), animações de idle e corrida, arena de teste, câmera follow e limites do mapa. A sessão ativa é restaurada após recarregar a página; o perfil mantém a seleção e os desbloqueios.


## Sistema de inimigos e combate recebido

- **Brute:** perseguição e ataque corpo a corpo com janela de impacto sincronizada à animação.
- **Crawler:** movimentação rápida e ataques corpo a corpo em intervalos menores.
- **Spitter:** mantém distância do operador e dispara projéteis direcionais.
- **Bloater:** aproximação seguida de explosão em área.

### Inimigos novos

Seis inimigos com arte própria em pixel art, gerada por código quando o jogo carrega (`src/core/creatureSprites.js`), no mesmo formato das folhas desenhadas à mão (quadros de 64×64, 8 direções, animações de parado, correr, ataque, dano e morte com eventos). O ataque de longe é sempre avisado no chão, como os golpes dos chefes.

| Inimigo | Tipo | Entra na wave | Como age |
| --- | --- | --- | --- |
| **Ácaro** | Enxame | 3 | Inseto voador pequeno e fraco que cai em bando (4 a 7) e **voa por cima das paredes** para cercar e morder |
| **Vigia** | Atirador | 7 | Tripé com olho-lente: fica longe (260 a 460), mira uma **linha de laser marcada no chão** (para na primeira parede) e dispara 0,7 s depois |
| **Simbionte** | Suporte | 9 | Água-viva que flutua atrás do grupo e, a cada 3,5 s, **cura 10% da vida** dos inimigos em volta (raio 190) e dá uma casca verde de **−35% de dano** por 3 s; foge quando você chega perto |
| **Morteiro** | Artilharia | 12 | Carapaça com canhão: de até 520, lança uma **bomba em arco** que cai onde você estava (círculo marcado, 1,2 s) |
| **Espreitador** | Especial | 14 | Assassino **invisível** (só um tremor no ar; a mira automática não pega). De tempos em tempos marca um ponto roxo atrás de você, **teleporta** e ataca; aparece ao atacar, teleportar ou levar dano |
| **Gosma** | Especial | 18 | Bolha ácida que anda aos pulos; ao morrer **se divide em 2** menores e mais rápidas, e cada uma em mais 2 (7 corpos no total) |

No co-op o convidado vê tudo igual: os inimigos, a linha do laser, a bomba voando, o pulso de cura e a casca, e o tremor do Espreitador.
- **Waves (`src/core/WaveDirector.js`):** 100 waves com anúncio (3 s), combate e intervalo (6 s). A quantidade de inimigos cresce de forma **exponencial**: 26 na primeira wave e +12% a cada wave (≈ 56 na 6ª, 112 na 12ª, até 420), e o limite de vivos ao mesmo tempo sobe junto (24 → 150). Um terço da wave cai logo no começo (leva de abertura); o resto chega em grupos cada vez maiores. A wave termina quando todos são derrotados; se passar de 75 s, ela avança sozinha e quem sobrou continua na arena (a pressão acumula).
- **Hordas:** a partir da wave 2 (fora das waves de chefe), a cada ~17 s (até 8 s nas waves altas) uma horda de 7 a 30 inimigos, quase todos Brutes, cai junta num ponto a 430–820 de um operador. O aviso no chão é âmbar e maior, toca um alarme, aparece "HORDA CAINDO" no topo e setas na borda da tela apontam para ela.
- **Desbloqueio de mobs:** Brute desde a wave 1; Ácaro na 3; Spitter na 4; Vigia na 7; Simbionte na 9; Morteiro na 12; Espreitador na 14; Crawler na 16; Gosma na 18; Bloater na 26, cada um com chance crescente de aparecer.
- **Chefes (`src/core/bosses.js`):** a cada 5 waves aparece um chefe diferente, com nome, cor, tamanho e golpes próprios, no canto mais distante do esquadrão. A chegada mostra o nome grande na cor dele. A wave só termina quando ele cai, e cada aparição tem 55% mais vida e 15% mais dano que a anterior. Depois do sexto a lista recomeça com os chefes **ascendidos**.

| Wave | Chefe | Golpes especiais |
| --- | --- | --- |
| 5 | **Vorgath, o Devorador de Estrelas** | Chuva de Estrelas Mortas, Investida do Devorador, Colapso Estelar |
| 10 | **Kryxis, a Rainha da Colmeia** | Chamado da Colmeia (crias caem do céu), Chuva Ácida (poças), Sopro Corrosivo (cone), Bote da Rainha |
| 15 | **Magmor, o Coração da Forja** | Anéis de Magma (anéis em sequência), Erupção (poças de lava), Avalanche de Brasa |
| 20 | **Glaciarca, a Imperatriz do Gelo** | Lanças de Gelo (raios em cruz), Granizo Eterno, Campo Glacial |
| 25 | **Nyxalor, o Arauto do Vazio** | Salto do Vazio (teleporte), Grade do Vazio, Implosão Sombria, Ecos do Abismo |
| 30 | **Ômega-9, o Executor Orbital** | Bombardeio Orbital (persegue você), Malha de Lasers, Protocolo Cruz, Reforços Sintéticos |

- **Golpes marcados (`src/core/hazards.js`):** todo golpe especial desenha no chão a área exata (círculo, linha, cone ou anel) antes de acertar. A marca vai se enchendo e pisca em branco no último instante; quem sai dela a tempo não leva dano. Algumas áreas viram poças que ferem a cada 0,5 s. O nome do golpe aparece embaixo da barra do chefe. No enfurecido (metade da vida) os golpes vêm mais rápido e maiores. Os **elites** também têm um golpe marcado: o Brute salta onde você está, o Spitter dispara artilharia e o Crawler dá uma investida.
- **HUD de wave:** painel fixo no alto, ao centro, com o número da wave, quantos inimigos faltam (ou "derrote o chefe") e a contagem do intervalo.
- **Minimapa:** no canto superior direito, a arena inteira com as estruturas, a área que a câmera mostra, inimigos (vermelho; Spitters em laranja; grandes e elites maiores, elites em dourado; aliados reanimados em verde), quedas a caminho piscando, hordas com anel âmbar, o chefe como um losango vermelho pulsando, você em ciano e o aliado em amarelo. Dá para desligar nas configurações.
- **Seta do chefe:** com o chefe fora da tela, uma seta vermelha maior na borda aponta para ele, com "CHEFE" e a distância.
- **Chefe derrotado sobe um nível:** derrotar um chefe completa a barra de experiência de todos os operadores. Cada um sobe um nível na hora (com os +10 de vida máxima), ganha uma rerrolagem, e a escolha desse nível traz uma carta Prismática garantida.
- **Elites e Núcleos Estelares:** a partir da wave 3, de 2,5% a 6% dos inimigos que caem são elites (aviso dourado no chão, aura dourada, 3,5× vida, +30% de dano, 20% maiores, barra de vida sempre visível). Ao cair, o elite solta um **Núcleo Estelar**: recolher dá experiência para quem pegou (15 + 3 por wave, multiplicada pelo mapa e pelos bônus de experiência) e cura 2 de vida. No co-op o núcleo é só de quem recolhe, como a experiência. A ideia vem dos órgãos que se tira dos inimigos no Bioprototype.
- **Experiência:** inimigos derrotados soltam bolinhas pequenas de XP (mais bolinhas nos inimigos fortes, 16 no chefe). Perto do operador elas são puxadas como um ímã; no intervalo entre waves, todas vêm sozinhas. Cada nível vale uma escolha de aprimoramento (veja abaixo).
- **Spawn pelo mapa inteiro (`src/core/enemyDrops.js`):** cada inimigo cai do céu como uma estrela, num ponto sorteado entre três tipos: em volta do esquadrão, logo fora da tela (40%); à vista, a 300–560 de distância (25%); ou em qualquer lugar da arena (35%). Nada cai a menos de 260 de um operador, dentro de estruturas ou em áreas fechadas. Antes da queda aparece uma marca vermelha no chão (~1 s), depois o rastro da estrela e o impacto; o inimigo chega atordoado por 0,35 s.
- **Multidões:** inimigos vizinhos se afastam um pouco (grade espacial, custo linear), então hordas ficam espalhadas em vez de empilhadas. Inimigos longe recalculam a rota a cada poucos quadros, só o que está na tela é desenhado e, no co-op, o convidado só recebe os inimigos a até 1500 dele. Com mais de 24 inimigos na tela, as barras de vida escondem o texto "vida / máx.".
- **Experiência por nível:** 30, 46, 64, 84, 107… 312 no nível 10 (20 × 1,3^(nível − 1) + 10 × nível). Cada nível custa 30% mais que o anterior, então subir fica cada vez mais difícil.
- O operador possui 100 pontos de integridade, janela curta de invulnerabilidade após receber dano, HUD de vida/tempo/ameaças/eliminação e tela de derrota com reinício.
- O Fuzil de Pulso começa com 1 de dano por disparo, cadência de 1,5 segundo e alcance de aquisição de 300 unidades. O cursor prioriza o inimigo apontado quando ele está dentro do alcance; caso contrário, o disparo automático seleciona o inimigo mais próximo ao alcance. Eliminações são registradas no perfil e liberam o Arsenal.
- Os atlases JSON controlam os eventos de impacto das animações; as spritesheets são carregadas e validadas antes da partida.

