# Catálogo Profissional — versão 1.2.5

PWA privado para organizar catálogos em PDF de fornecedores, apresentar produtos aos clientes, marcar favoritos e gerar orçamentos.

## Compatibilidade com a versão anterior

A versão 1.2.5 mantém:

- o banco `CatalogoProfissionalDB`;
- o esquema Dexie na versão `1`;
- as tabelas de fornecedores, catálogos, clientes, favoritos e orçamentos;
- os PDFs já armazenados no IndexedDB;
- o fluxo de cadastro, edição, exclusão, busca, modo cliente, favoritos, orçamento e WhatsApp.

A atualização não apaga os dados existentes do navegador.

## Refinamentos preservados e ampliados

- Ilustração do painel preservada em celulares, com tamanho reduzido.
- Menu inferior reorganizado em uma única linha com os seis ícones funcionais.
- Altura da navegação reduzida, incluindo ajuste para orientação horizontal.
- Rodapé com foto e assinatura compactado no celular.
- Pilha de fontes alterada para fontes nativas do sistema.
- Uppy configurado para herdar a fonte do aplicativo, eliminando requisições quebradas para arquivos Inter `.woff2`.
- Cache do PWA atualizado para `catalogo-profissional-v1.2.5`.

## Melhorias acumuladas até a versão 1.2.5

### Visualizador de PDF

- Área de visualização ampliada em celular, tablet, desktop e Smart TV.
- Modal com até 98% da largura e 96% da altura disponível.
- Ajuste automático do PDF à largura real do visualizador.
- Campo destacado para digitar diretamente o número da página, com botão **Ir** e suporte à tecla Enter.
- Validação de páginas inexistentes com mensagem clara.
- Botões de página anterior e próxima preservados.
- Página atual e total de páginas exibidos na barra de controles.
- Zoom de 50% a 300%, com aumentar, diminuir e redefinir.
- Zoom relativo preservado ao trocar de página e ao girar a tela.
- Redimensionamento automático em orientação vertical e horizontal.
- Renderização nítida considerando `devicePixelRatio`.
- Limite de pixels do canvas para evitar uso excessivo de memória.
- Cancelamento da renderização anterior em trocas rápidas de página.
- Carregamento de somente uma página por vez.
- Estado de carregamento e porcentagem para PDFs grandes.
- Tratamento de PDF inválido, corrompido ou protegido por senha.
- Controles em duas linhas no celular, mantendo o campo de página visível e fácil de editar.
- Área de upload do Uppy corrigida para não ser cortada em telas estreitas.
- Texto do seletor de PDF reduzido e adaptado para toque.
- Input nativo de arquivo mantido apenas como fallback quando o Uppy não carregar.
- Teclas `←` e `→` para páginas, `+` e `-` para zoom, `0` para ajustar e `Esc` para fechar.
- Foco devolvido ao botão que abriu o PDF.

### Código e acessibilidade

- Visualizador separado em `js/pdf-viewer.js`.
- Configurações centralizadas em `js/config.js`.
- Listas dinâmicas renderizadas com APIs do DOM, sem `innerHTML` com dados do usuário.
- Foco visível e contenção de foco no modal.
- `aria-label`, `aria-live`, `aria-modal` e mensagens de estado.
- Suporte a `prefers-reduced-motion`.
- Controles maiores para toque e telas de Smart TV.

### PWA e cache

- Cache atualizado para `catalogo-profissional-v1.2.5`.
- Exclusão automática dos caches antigos do mesmo aplicativo.
- Navegação com estratégia `network-first` e fallback offline.
- Recursos estáticos com estratégia `cache-first`.
- O service worker não retorna mais `index.html` incorretamente para scripts, imagens ou estilos ausentes.
- Novos módulos JavaScript incluídos no app shell.

## Tecnologias utilizadas

- PDF.js
- Dexie.js / IndexedDB
- Fuse.js
- Uppy
- SweetAlert2
- Day.js
- Zod
- jsPDF
- Phosphor Icons
- HTML, CSS e JavaScript modular
- PWA com manifest e service worker

## Estrutura principal

```text
catalogo-profissional-v1.2.5/
├── assets/
│   ├── icons/
│   └── images/
├── css/
│   └── styles.css
├── js/
│   ├── app.js
│   ├── config.js
│   └── pdf-viewer.js
├── index.html
├── manifest.json
├── service-worker.js
└── README.md
```

## Como testar localmente

Abra a pasta no VS Code e use o Live Server, ou execute:

```bash
npx serve .
```

Não abra apenas clicando duas vezes em `index.html`, porque módulos ES, service worker e PWA precisam de um servidor HTTP ou HTTPS.

## Como testar a atualização do PWA

1. Publique a nova versão no mesmo endereço usado pela versão anterior.
2. Abra o aplicativo conectado à internet.
3. Recarregue a página uma vez para o novo service worker ser instalado.
4. Feche completamente o aplicativo instalado.
5. Abra novamente pelo ícone da tela inicial.
6. Confirme no DevTools, em **Application → Cache Storage**, que existe o cache `catalogo-profissional-v1.2.5`.
7. Confirme que caches antigos `catalogo-profissional-v1.1.0` foram removidos.
8. Ative o modo offline no DevTools e recarregue para testar o app shell.

Durante testes locais, se o navegador insistir em uma versão antiga:

1. DevTools → **Application**;
2. **Service Workers** → `Unregister`;
3. **Storage** → `Clear site data`;
4. recarregue a página.

> Limpar os dados do site também remove o IndexedDB. Faça isso somente em ambiente de teste ou após exportar os dados importantes.

## Limitações atuais

- As bibliotecas externas continuam carregadas por CDN e são armazenadas pelo service worker após a primeira abertura online.
- Os PDFs permanecem salvos apenas no navegador/dispositivo atual.
- Cada PDF pode ter até 200 MB, desde que exista armazenamento suficiente no dispositivo. Arquivos grandes podem levar mais tempo para salvar e abrir.
- Sincronização entre vendedores ainda exige uma futura integração com Supabase.

## Crédito

**Desenvolvido por Edivandro Lima**, com foto no rodapé de forma discreta e responsiva.


## Ajuste v1.2.3

- O modo cliente permanece visível em celulares e tablets.
- Foi adicionado um controle compacto acima da navegação inferior.
- O controle permite ativar e desativar o modo cliente em telas menores.
- O estado continua salvo na mesma chave do `localStorage`, preservando compatibilidade.

## Ajuste v1.2.4

- O controle móvel do modo cliente foi removido da posição flutuante sobre o conteúdo.
- O botão agora fica dentro do cabeçalho, ao lado do título da página, sem cobrir o rodapé.
- O controle usa texto curto em celulares e vira somente ícone em telas de até 390 px.
- O estado ativo continua identificado pela cor verde, pelo ícone, por `aria-pressed` e pelo `aria-label`.
- A mesma chave do `localStorage` e o mesmo controle lateral foram preservados.
- O IndexedDB e todos os dados existentes permanecem compatíveis.
- Cache do PWA atualizado para `catalogo-profissional-v1.2.5`.


## Versão 1.2.5

- remove o aviso flutuante do modo cliente para não cobrir o rodapé;
- mantém o estado ativo visível no controle lateral e no botão compacto;
- oculta o botão **Instalar app** em execução standalone e após o evento de instalação;
- registra localmente que o PWA foi instalado para não voltar a oferecer a instalação no mesmo navegador;
- aumenta o limite de PDF de 40 MB para 200 MB;
- verifica o armazenamento disponível antes de aceitar arquivos grandes;
- solicita armazenamento persistente quando suportado;
- trata falhas de cota do IndexedDB com mensagens claras.
