# Sinuca 3D

Jogo de sinuca (bola 8) em 3D, no navegador, com física própria, bot e partida em rede local pelo Radmin VPN.

## Como rodar

Requisito: [Node.js](https://nodejs.org) 18 ou mais novo, só no PC de quem hospeda.

**Windows:** dê dois cliques em `Iniciar Sinuca.bat`. Ele instala a dependência na primeira vez, inicia o servidor e abre o navegador.

**Manual:**

```
npm install
npm start
```

Depois abra `http://localhost:3000`. Para usar outra porta, defina a variável `PORT`.

## Jogar em rede (Radmin VPN)

1. Os dois abrem o Radmin VPN e entram na mesma rede.
2. Quem hospeda abre o `Iniciar Sinuca.bat` e escolhe **Partida em rede**.
3. O outro abre no navegador o endereço `http://26.x.x.x:3000` que aparece na janela do servidor, e escolhe **Partida em rede**.
4. Se o Windows perguntar, permita o Node.js no firewall.

Os dois primeiros que conectam jogam. Os demais assistem. O servidor valida a vez e calcula cada tacada.

## Modos

- 2 jogadores no mesmo PC
- Contra o bot: fácil, médio ou difícil
- Partida em rede

## Controles

| Ação | Controle |
|---|---|
| Girar a mira e a câmera | Arrastar com o botão direito (`Shift` para ajuste fino) |
| Mira milimétrica | `A` / `D` ou setas |
| Tacada | Segurar o botão esquerdo, puxar o mouse para trás e soltar |
| Ponto da tacada (efeito) | Clicar na bola no canto inferior esquerdo |
| Inclinar o taco (salto, massé) | `W` / `S` ou o controle deslizante |
| Zoom | Roda do mouse |
| Vista de cima (só para olhar: não mostra o taco nem permite mirar) | `V` |
| Cancelar tacada / abrir menu | `Esc` |
| Posicionar a branca (bola na mão) | Clicar na mesa, atrás da linha |

Não há linha guia.

## Regras

**Grupos:** lisas (1 a 7) e listradas (9 a 15). A 8 não pertence a ninguém. O grupo é definido pela primeira bola encaçapada legalmente. Quem acerta continua jogando. Não é preciso cantar a caçapa.

**Castigo:** depois de definidos os grupos, uma falta faz sair da mesa a bola de menor número de quem sofreu a falta. Antes disso, a falta só passa a vez.

**Faltas:**

- encaçapar a branca
- não acertar nenhuma bola, ou lançar bola para fora da mesa
- acertar primeiro uma bola do adversário (se for de propósito, saem duas bolas dele)
- encaçapar uma bola do adversário (ela fica fora)
- bater primeiro na preta antes da hora
- bi-toque, com a branca quase colada em outra bola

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
- Não há reconexão automática: se a conexão cair, aperte `Esc` e entre de novo.
- Desgaste do pano, giz e vibração do taco não são simulados.
