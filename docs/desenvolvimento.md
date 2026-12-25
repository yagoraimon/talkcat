# Desenvolvimento

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `plugin/talkcatLive/` | O plugin de lives (o que é próprio do TalkCat) |
| `vesktop/` | Vesktop modificado: nome, ícones, Vencord embutido, sem autoatualização |
| `scripts/build-vencord.mjs` | Baixa o Vencord em um commit fixo, copia o plugin e compila |
| `tests/` | Testes da lógica de exibição |

## Compilar

Precisa de Node 24, pnpm e git.

```sh
node scripts/build-vencord.mjs
cd vesktop
pnpm install --frozen-lockfile
pnpm package
```

O instalador sai em `vesktop/dist/`. Edite o plugin em `plugin/`, nunca na pasta `vencord/`, que é recriada pelo script.

```sh
node tests/view.test.mjs
```

## Publicar uma versão

1. Mude `version` em `vesktop/package.json`.
2. Anote as mudanças em `CHANGELOG.md`.
3. Commit, e então:

```sh
git tag v1.8.1
git push origin main v1.8.1
```

O GitHub Actions compila para Windows, Linux e macOS e cria a Release.

## Quando o Discord atualizar

O plugin se encaixa no código do Discord por patches em `plugin/talkcatLive/index.tsx`. Se um botão ou selo sumir, procure no console do app por `Patch by TalkcatLive had no effect`.

Para atualizar o Vencord, troque `VENCORD_COMMIT` em `scripts/build-vencord.mjs`.
