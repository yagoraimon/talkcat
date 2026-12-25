<p align="center">
  <img src="docs/banner.svg" alt="TalkCat: Discord com lives P2P para o seu grupo" width="820">
</p>

<p align="center">
  <a href="../../releases/latest"><b>Baixar</b></a> ·
  <a href="#instalação">Instalação</a> ·
  <a href="#primeiro-uso">Primeiro uso</a> ·
  <a href="#segurança-e-privacidade">Privacidade</a> ·
  <a href="docs/desenvolvimento.md">Desenvolvimento</a>
</p>

TalkCat é um cliente de Discord para computador, feito sobre o [Vesktop](https://github.com/Vencord/Vesktop) e o [Vencord](https://github.com/Vendicated/Vencord), com um plugin próprio de transmissão de tela e câmera direto entre os computadores do grupo.

> [!WARNING]
> Clientes modificados são contra os Termos de Serviço do Discord. Sua conta pode ser suspensa. Use por sua conta e risco. Este projeto não tem ligação com o Discord, o Vesktop ou o Vencord.

<p align="center">
  <img src="docs/chamada.svg" alt="Ilustração de uma chamada com uma transmissão ao vivo" width="820">
  <br><sub>Ilustração, não é uma captura de tela.</sub>
</p>

## O que faz

- Transmite **tela e câmera** pelos botões normais da chamada.
- Mostra o selo **AO VIVO** no canal de voz, com prévia ao passar o mouse.
- Cada live ganha um quadro na chamada, com **Assistir transmissão**, volume e tela cheia.
- Desliga sua câmera e tela quando você sai da chamada ou troca de canal.
- Vídeo vai direto de um computador para o outro (WebRTC). Não há servidor de vídeo.

Só quem usa o TalkCat, com a mesma senha, vê as transmissões. No Discord comum elas não aparecem.

## Instalação

Baixe o arquivo do seu sistema em **[Releases](../../releases/latest)**. Os instaladores não são assinados, por isso o sistema avisa na primeira vez.

| Sistema | Arquivo | Como instalar |
|---|---|---|
| Windows | `TalkCat-Setup-x.y.z.exe` | Abra. No aviso do SmartScreen, **Mais informações** → **Executar assim mesmo**. |
| Linux | `TalkCat-Linux-x.y.z.AppImage` ou `.deb` | AppImage: `chmod +x` e execute. Debian/Ubuntu: `sudo apt install ./TalkCat-Linux-x.y.z.deb`. |
| macOS | `TalkCat-Mac-x.y.z.dmg` | Arraste para Aplicativos. Depois do bloqueio, **Ajustes** → **Privacidade e Segurança** → **Abrir Mesmo Assim**. |

No macOS, se aparecer "o app está danificado": `xattr -cr /Applications/talkcat.app`. Para transmitir, permita **Gravação de Tela**.

Não há atualização automática: para atualizar, instale a versão nova por cima.

> A versão Windows é a mais usada. Linux e macOS são gerados automaticamente e foram pouco ou nada testados.

## Primeiro uso

1. Entre na sua conta do Discord.
2. Abra **Configurações** → **Vencord** → **Plugins** → **TalkcatLive** (engrenagem).
3. **Senha da sala:** a mesma para todo o grupo. Use 20 caracteres ou mais, aleatórios.
4. **ID do servidor:** botão direito no servidor → **Copiar ID** (ative antes o Modo desenvolvedor, em Configurações → Avançado). Vazio vale para uma sala global.
5. Entre em uma chamada e use os botões de tela ou câmera.

## Qualidade

O padrão é até 8000 kbps **por pessoa assistindo**, com no máximo 5 pessoas. Com 3 assistindo, seu upload precisa aguentar cerca de 24 Mbps. No mesmo menu do plugin dá para mudar o bitrate, o codec e a prioridade (nitidez ou fluidez).

## Segurança e privacidade

- A sinalização passa por servidores MQTT **públicos**, cifrada com AES-GCM usando a senha. Senha curta pode ser quebrada.
- A miniatura da sua tela também passa por eles, cifrada.
- Como a conexão é direta, **quem assiste consegue ver seu endereço IP**, e você o dele.
- Quem tiver a senha consegue assistir. Compartilhe só com quem você confia.
- Algumas redes bloqueiam conexão direta. Nesses casos, configure um servidor TURN.

## Como funciona

```mermaid
flowchart LR
    A[Seu TalkCat] -- sinalização cifrada --> M[(Servidor MQTT público)]
    M -- sinalização cifrada --> B[TalkCat do amigo]
    A <== vídeo e áudio direto, WebRTC ==> B
```

## Licença e créditos

[GPL-3.0](LICENSE). Construído sobre o [Vesktop](https://github.com/Vencord/Vesktop) e o [Vencord](https://github.com/Vendicated/Vencord), que são dos seus respectivos autores.
