# Painel Casa

Painel dinâmico para a TV Samsung (Tizen): relógio, agenda Google, clima e o que mais vier.

## Como funciona
- **Na TV** fica só a *casca* (`shell/`), instalada uma vez via Apps2Samsung. Ela guarda o link
  secreto da agenda (em `shell/local-config.js`, que **nunca** vai para este repositório).
- **Este repositório**, publicado no GitHub Pages, contém o painel em si. A casca baixa a versão
  mais recente, guarda uma cópia offline e confere a cada 2 minutos se `manifest.json` mudou.
- Para publicar uma mudança: edite os arquivos e **aumente `version` em `manifest.json`**.
  A TV recarrega sozinha.

## Arquivos
| Arquivo | O que é |
|---|---|
| `settings.json` | Tema (fonte, cores, fundo), aviso (`banner`), clima, modo noturno, agendas públicas |
| `board.html` / `style.css` / `app.js` | Layout, visual e lógica do painel |
| `calendar.js` + `ical.min.js` | Leitura dos arquivos .ics (eventos recorrentes, exceções) |
| `loader.js` | Carregador usado pela casca e pela prévia |
| `index.html` | Prévia no navegador com dados de demonstração |
| `shell/` | Código da casca da TV (`build.sh` gera o `.wgt`) |

## Tema (`settings.json` → `theme`)
- `font`: nome de uma fonte do Google Fonts (ex.: `"Inter"`, `"Poppins"`, `"Manrope"`)
- `background`, `card`, `row`, `text`, `muted`, `accent`, `warn`: cores
- `backgroundImage`: URL de uma imagem de fundo; `backgroundDim`: 0–1 (escurecimento)
