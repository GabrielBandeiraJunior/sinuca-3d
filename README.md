# Sinuca 3D

Jogo de sinuca (bola 8) em 3D, no navegador, com física própria, bot e partida em rede local pelo Radmin VPN.

## Como rodar

Requisito: [Node.js](https://nodejs.org) 18 ou mais novo, só no PC de quem hospeda.

**Windows:** dê dois cliques no `Sinuca.exe` ou em `Iniciar Sinuca.bat`. O servidor abre sem console, o jogo abre em janela própria (modo aplicativo do Edge ou do Chrome), e o endereço para o amigo aparece no menu. Cerca de 30 segundos depois de você fechar o jogo, o servidor encerra sozinho.

**Manual:**

```
npm install
npm start
```

Depois abra `http://localhost:3000`. Para usar outra porta, defina a variável `PORT`.

## Versão .exe

`npm run exe` gera `dist/Sinuca.exe`, que roda sem Node.js instalado: dois cliques abrem o servidor e o navegador. O arquivo não é assinado, então o Windows pode mostrar um aviso na primeira vez (**Mais informações** > **Executar assim mesmo**). A pasta `dist` não vai para o repositório.

## Versões e atualização

O menu mostra a versão do jogo e tem o botão **Baixar a versão mais recente**, que baixa o `Sinuca.exe` da última release. Quando há uma versão nova publicada, o menu avisa. No `.exe`, o botão baixa, confere o arquivo, substitui o jogo e reinicia, com a janela aberta. Quem entra pela rede não precisa baixar nada.

Para lançar uma versão (com tudo já salvo em commit e o jogo fechado):

```
npm run release -- 1.2.0
```

## Bar e rádio

A mesa fica num boteco, com uma mesinha e um rádio ao lado. Clique com o **botão direito no rádio** (ou no botão **📻 Rádio**) para montar a fila de músicas com links do YouTube ou links diretos de áudio (.mp3). O som vem do rádio: fica mais baixo quando a câmera se afasta. Há chiado de estação e de sintonia junto. Em links .mp3 a música também ganha timbre de rádio velho (mono, sem graves, alto-falante saturado), lado (esquerda/direita) e eco do salão; no YouTube o navegador só permite mudar o volume. Na rede, a fila é da sala: qualquer jogador adiciona, muda a ordem, toca, pausa e ajusta o volume. Em **⚙ Ajustes** há um volume do rádio só para o seu computador. Precisa de internet. Spotify não é aceito.

## Salas, personagens e configurações

- **Salas:** no menu, crie uma sala ou entre em uma da lista. Dois jogam; os demais entram com **Só entrar** e andam pelo bar, usam o rádio, fumam, bebem e sentam, sem mexer na mesa nem na partida. Cada sala tem sua partida e seu rádio.
- **Encerrar sala:** no PC que hospeda, botão dentro da sala ou na lista de salas. Todos voltam ao menu. A sala continua aberta mesmo vazia, até ser encerrada ou o jogo fechar. Esc abre o menu sem sair da mesa: **Voltar**, na lista, retoma a partida.
- **Passear:** tecla `F`. Ande com `W A S D` (`Shift` corre), arraste para girar a câmera e use a roda para o zoom. `V` alterna 1ª e 3ª pessoa, `E` senta ou levanta, `1` cigarro, `2` cerveja, `3` cachaça, `4` caipirinha.
- **Tontura:** depois de 6 cervejas, 3 cachaças ou 4 caipirinhas (misturando, somam), a vista começa a balançar e o andar entorta. Passa com o tempo.
- **Menu de mesas:** seu nome no topo, busca pelo nome, ordenação por criação ou quantidade de pessoas, filtro com/sem bot. Cada mesa mostra quantas pessoas há, o jogo e o modo. O rádio só toca para quem está numa mesa.
- **Mesa em rede:** senha opcional, conversa e reações (tecla T), fila de próximos (quem perde dá a vez) e torneio mata-mata.
- **Giz:** botão direito no giz (na borda da mesa) põe na mão; **G** passa na ponta do taco, que fica azul por 4 tacadas. Sem giz o taco espirra mais fácil e pega menos efeito. Dá para arrastar o giz, e o taco não o atravessa.
- **Molduras:** botão Moldura põe foto, GIF ou vídeo nas paredes, móveis ou chão (botão direito para mover ou remover). Cada moldura aparece só na sala em que foi colocada, para todos que estão nela; em mesas sem rede, só naquele modo. Quando a sala é encerrada, as molduras dela são apagadas.
- **Personagem:** pele, camisa, cabelo e penteado em Configurações. Mesas de bot e treino podem ser assistidas.
- **PCs modestos:** em vídeo integrado o jogo começa mais leve e reduz a resolução da cena sozinho quando precisa.
- **Efeitos visuais:** brilho das luzes, cor de boteco, sombras de contato, relevo, neon, chuva na porta, tremor nas tacadas fortes, rastro das bolas, anel na caçapa, confete na vitória, facho de luz, poeira no ar, mariposas e ventilador de teto. Dá para desligar em Configurações.
- **⚙ Configurações:** resolução, sombras, limite de quadros, suavização, placa de vídeo, controles e volumes.

## Conta, voz, celular e instalação

- **Perfil (com conta):** estatísticas, histórico, ranking e amigos. Só partidas 1 contra 1 em rede, com os dois na conta, mudam os pontos.
- **Mata-mata:** escolha em "Jogo". De 3 a 5 jogadores; vence o último que ainda tiver bolas.
- **Lições de efeito:** botão no menu.
- **Voz na sala:** abre uma janela do serviço de contas; o áudio vai direto entre os jogadores.
- **Celular:** na mesma rede Wi-Fi de quem hospeda, abra o endereço mostrado no menu. O Radmin VPN não existe no celular.
- **Instalar:** no `.exe`, o botão "Instalar neste PC" copia o jogo e cria os atalhos.

## Jogar em rede (Radmin VPN)

1. Os dois abrem o Radmin VPN e entram na mesma rede.
2. Quem hospeda abre o `Iniciar Sinuca.bat` e escolhe **Partida em rede**.
3. O outro abre no navegador o endereço `http://26.x.x.x:3000` que aparece na janela do servidor, e escolhe **Partida em rede**.
4. Se o Windows perguntar, permita o Node.js no firewall.

Os dois primeiros que conectam jogam. Os demais assistem. O servidor valida a vez e calcula cada tacada.

## Modos

- 2 jogadores no mesmo PC
- Contra o bot: fácil, médio ou difícil
- Treino livre: `Ctrl` + arrastar move uma bola, `Z` desfaz a tacada, e há um botão para arrumar as bolas
- Partida em rede

## Recursos

- Nome do jogador e placar de vitórias
- Replay da última tacada (botão ou `R`)
- Ajustes (⚙): sensibilidade da mira e da força, e volume de cada tipo de som
- Na rede, você vê o taco e o ponto de contato do adversário

## Controles

| Ação | Controle |
|---|---|
| Girar a mira e a câmera | Arrastar com o botão direito (`Shift` para ajuste fino) |
| Mira milimétrica | `A` / `D` ou setas |
| Tacada | Segurar o botão esquerdo, puxar o mouse para trás e empurrar para a frente; a velocidade do empurrão é a força |
| Ponto da tacada (efeito) | Clicar na bola no canto inferior esquerdo. Fora do anel vermelho o taco espirra |
| Inclinar o taco (salto, massé) | `W` / `S` ou o controle deslizante |
| Zoom | Roda do mouse |
| Vista de cima (só para olhar: não mostra o taco nem permite mirar) | `V` |
| Cancelar tacada / abrir menu | `Esc` |
| Posicionar a branca (bola na mão) | Na vista de cima, clicar ou arrastar na área marcada atrás da linha |

Não há linha guia.

## Regras

**Grupos:** lisas (1 a 7) e listradas (9 a 15). A 8 não pertence a ninguém. O grupo é definido pela primeira bola encaçapada legalmente. Quem acerta continua jogando. Não é preciso cantar a caçapa.

**Castigo:** depois de definidos os grupos, uma falta faz sair da mesa a bola de menor número de quem sofreu a falta. Antes disso, a falta só passa a vez.

Se quem sofreu a falta já está só com a preta, a bola de castigo é a própria preta, e essa pessoa vence.

**Faltas:**

- encaçapar a branca
- não acertar nenhuma bola, ou lançar bola para fora da mesa
- acertar primeiro uma bola do adversário (se for de propósito, saem duas bolas dele)
- encaçapar uma bola do adversário (ela fica fora)
- bater primeiro na preta antes da hora

"De propósito" significa mirar direto e com pelo menos meia bola em uma bola do adversário. Se quem cometer essa falta tiver um adversário com apenas uma bola restante, perde a partida.

**Vitória:** depois de eliminar o seu grupo, encaçape a 8. Derrubar a 8 antes da hora, ou junto com a branca, perde a partida. Na saída, a 8 volta para a mesa.

## Física

- Deslizamento e rolamento com atrito do pano
- Puxada, seguida, parada e efeito lateral
- Atrito entre bolas (transferência de efeito)
- Tabelas que respondem ao efeito, e bicos nas caçapas
- Curva e massé com o taco inclinado, salto e quique
- Desvio da branca ao bater de lado e taco espirrando (miscue)

Mesa de 2,24 m × 1,12 m e bolas de 57,15 mm.

## Estrutura

```
server.js            servidor HTTP e WebSocket (juiz da partida em rede)
test.js              testes de física e regras (npm test)
public/
  index.html         interface e menu
  main.js            controles, câmera e modos de jogo
  sound.js           sons (gravações + sintetizados)
  sounds/            gravações de SURAJ KISPOTTA, Pool And Billiards SFX (CC0)
  scene.js           cena 3D (Three.js)
  bot-worker.js      roda o bot fora da thread principal
  shared/physics.js  física
  shared/game.js     estado da partida e regras
  shared/bot.js      bot
  vendor/            Three.js (licença MIT, ver vendor/LICENSE)
```

## Ajustar a física

As constantes ficam no topo de `public/shared/physics.js`: atrito do pano (`MU_SLIDE`, `MU_ROLL`), elasticidade das bolas e das tabelas (`E_BALL`, `E_CUSHION`) e quique (`E_SLATE`). A força máxima fica em `MAX_POWER`, em `public/main.js`. Depois de mudar, rode `npm test`.

## Limitações

- A conexão pelo Radmin ainda precisa ser testada entre dois PCs.
- Se a conexão cair, o jogo reconecta sozinho. Se o servidor for fechado, a partida se perde.
- Desgaste do pano, giz e vibração do taco não são simulados.

## Outros jogos

Escolha em **Jogo**, no menu. A Bola 8 segue as regras descritas acima.

| Jogo | Como se vence | Regras principais |
|---|---|---|
| Bola 9 | encaçapar a 9 em tacada limpa | bater primeiro na bola de menor número; falta dá bola na mão em qualquer lugar; três faltas seguidas perdem |
| Bola 10 | encaçapar a 10 (na saída ela volta à mesa) | como a Bola 9, sem cantar a caçapa |
| 14.1 contínua | fazer 30 pontos | 1 ponto por bola; falta tira 1; quando sobra uma, as outras 14 são rearmadas |
| Snooker | mais pontos ao fim da mesa | vermelha (1) e colorida (2 a 7) alternadas, depois as coloridas em ordem; falta dá de 4 a 7 ao adversário; branca na mão só no D |

Simplificações: não se canta bola nem caçapa, não há árbitro para "miss" e "free ball" no snooker, nem "push out" na Bola 9. O snooker usa a mesma mesa e o mesmo tamanho de bola da sinuca.
