# Relatório de atualização — Catálogo Profissional 1.2.5

## Melhorias implementadas

- A ilustração do painel continua visível abaixo de 640 px e passa a usar tamanho reduzido e responsivo.
- O menu inferior agora mantém Painel, Fornecedores, Catálogos, Clientes, Favoritos e Orçamentos na mesma linha.
- A barra inferior teve altura, espaçamentos, ícones e sombras reduzidos sem diminuir a área mínima de toque.
- O rodapé “Desenvolvido por Edivandro Lima” permanece com a foto e ficou mais discreto em celulares.
- Foram criados ajustes específicos para celulares em orientação horizontal.
- A aplicação passou a usar a pilha nativa do sistema, sem depender de arquivos locais de fonte.
- O componente Uppy herda essa pilha, evitando requisições 404 para Inter-Regular, Inter-Bold e Inter-ExtraBold.
- O cache do service worker foi atualizado para `catalogo-profissional-v1.2.5`, com remoção automática das versões anteriores.

## Compatibilidade preservada

Nenhuma alteração foi feita no banco Dexie, no esquema IndexedDB ou nas rotinas de fornecedores, catálogos, clientes, favoritos, orçamentos, PDF.js e PWA. Os dados da versão 1.2.1 permanecem compatíveis.

## Arquivos modificados

- `css/styles.css`
- `service-worker.js`
- `README.md`
- `RELATORIO-ATUALIZACAO.md`

## Testes recomendados após publicação

1. Abrir o app conectado à internet e recarregar uma vez.
2. Fechar e abrir novamente o PWA instalado para ativar o cache 1.2.5.
3. Testar em larguras de 320, 360, 390, 640, 768 e 1024 px.
4. Conferir os seis destinos do menu e o foco por teclado/controle remoto.
5. Verificar o console e a aba Network para confirmar a ausência de erros de fontes `.woff2`.


## Versão 1.2.3 — modo cliente responsivo

- Corrigido o desaparecimento do indicador ao reduzir a largura da tela.
- Adicionado botão compacto, funcional e acessível acima do menu inferior.
- Sincronização mantida entre o controle lateral, o controle móvel, a classe do `body` e o `localStorage`.
- Nenhuma alteração no IndexedDB ou nos dados existentes.
- Cache do PWA atualizado para `catalogo-profissional-v1.2.3`.

## Versão 1.2.4 — reposicionamento do modo cliente

- Analisada a sobreposição mostrada na gravação em telas reduzidas.
- O botão móvel deixou de usar `position: fixed` e foi movido para o cabeçalho responsivo.
- O rodapé e os cards deixam de ser cobertos durante a rolagem.
- O botão foi compactado para 34–36 px no celular e para ícone em telas muito estreitas.
- Mantidos foco visível, toque, teclado, `aria-pressed`, rótulo acessível e sincronização com `localStorage`.
- Nenhuma alteração no banco Dexie, nos PDFs, fornecedores, categorias, favoritos, clientes ou orçamentos.
- Cache atualizado para `catalogo-profissional-v1.2.4`.

### Arquivos modificados nesta versão

- `index.html`
- `css/styles.css`
- `js/app.js`
- `service-worker.js`
- `README.md`
- `RELATORIO-ATUALIZACAO.md`


# Atualização 1.2.5

## Correções

1. **Modo cliente e rodapé**
   - removido o selo fixo `body::before`;
   - o estado permanece indicado pelo switch lateral e pelo botão compacto;
   - nenhum elemento do modo cliente sobrepõe o rodapé.

2. **Instalação do PWA**
   - detecção de `display-mode: standalone/fullscreen`, iOS standalone e Android app referrer;
   - tratamento do evento `appinstalled`;
   - persistência do estado de instalação em `localStorage`;
   - regra CSS de segurança para ocultar o botão instalado.

3. **PDFs maiores**
   - limite elevado para 200 MB;
   - validação da cota livre com `navigator.storage.estimate()`;
   - margem de segurança e estimativa de overhead do IndexedDB;
   - solicitação de armazenamento persistente para arquivos grandes;
   - tratamento de `QuotaExceededError` sem apagar dados existentes.

## Compatibilidade de dados

O banco `CatalogoProfissionalDB` e seu schema versão 1 não foram alterados. Fornecedores, catálogos, clientes, favoritos e orçamentos existentes são preservados.
