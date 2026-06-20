# Simples Apuração RTC

Ferramenta web de apuração de créditos e débitos de IBS/CBS (Reforma
Tributária do Consumo, LC 214/2025). Ver `PRD_v3.md`, `SPEC_ARCHITECTURE_v3.md`,
`ROADMAP.md` e `CONTRIBUTING.md` (fora deste pacote) para a documentação
completa do produto.

## Status deste pacote: Sprint 0–3 completo (Upload, Apuração, Explorador, Conformidade, Temporal, Export)

```
src/
├── domain/models/FiscalDocument.ts
├── infrastructure/parsers/             ← parsing (ver detalhes abaixo)
├── application/
│   ├── services/
│   │   ├── TaxAnalyzerService.ts
│   │   └── ExportService.ts            ← Excel (2 abas) + CSV
│   └── store/useFiscalStore.ts         ← Zustand, estado em memória (RF-01)
├── components/
│   ├── layout/{Sidebar,Header}.tsx
│   ├── ui/{Card,Badge,Button,EmptyState,StampBadge}.tsx
│   ├── upload/UploadZone.tsx
│   └── explorer/DocumentDetailsModal.tsx
├── app/
│   ├── layout.tsx, globals.css
│   ├── page.tsx                        ← Upload (rota /)
│   ├── analysis/page.tsx               ← Apuração RTC (rota /analysis)
│   ├── explorer/page.tsx               ← Explorador (rota /explorer)
│   ├── temporal/page.tsx               ← Análise temporal (rota /temporal)
│   └── reports/page.tsx                ← Conformidade (rota /reports)
└── lib/utils.ts

tests/                                   ← fixtures NFS-e atualizadas (ABRASF real)
```

## ⚠️ Avisos importantes

1. **Sem autenticação ainda.** Qualquer pessoa com a URL consegue acessar
   e subir XMLs. Login (Supabase) é Sprint 6 — não exponha isto num
   domínio de produção real ainda.
2. **Todos os 4 parsers já foram validados com XML real** (NF-e, NFC-e,
   CT-e, NFS-e) — última pendência resolvida. Casos ainda não cobertos
   por fixture real: CT-e com `toma4` (tomador como quinta pessoa) e
   `toma3` códigos 1/2 (expedidor/recebedor) — ver aviso no parser.
3. **Build e testes não foram executados neste ambiente** (sandbox sem
   internet). A lógica de domínio/parsers/services foi type-checada
   manualmente com `tsc` + stubs; o código de UI (React/Next/Zustand/
   Recharts) foi revisado manualmente mas **não foi compilado** de fato —
   rode localmente:

```bash
npm install
npm test
npx tsc --noEmit
npm run build
```

**Ainda não implementado** (aparece esmaecido na barra lateral): Dossiê
IA (Gemini) e Configurações — ambos precisam de uma chave de API externa.
Autenticação (Supabase) também fica para depois.

## Decisões de schema confirmadas com XML real (NF-e/NFC-e)

- IBS/CBS por item: `det.imposto.IBSCBS.gIBSCBS.vIBS` e
  `det.imposto.IBSCBS.gIBSCBS.gCBS.vCBS`
- IBS/CBS totais do documento (preferencial): `total.IBSCBSTot.gIBS.vIBS`
  e `total.IBSCBSTot.gCBS.vCBS`
- Total do documento com IBS/CBS "por fora": `total.vNFTot` (fallback:
  `total.ICMSTot.vNF`)
- Regime do emitente: `emit.CRT` (1/2 = Simples Nacional, 3 = RPA)
- Chave de acesso: `protNFe.infProt.chNFe` (fallback: atributo `Id` de
  `infNFe`)
- Um campo de IBS/CBS **presente com valor 0** (operação imune/exemption)
  é tratado como diferente de **ausente** (não declarado) — distinção
  usada pela checagem de conformidade (RF-03.1).

## Decisões de schema confirmadas com XML real (NFS-e)

- O formato real em uso é **ABRASF 2.01** (`CompNfse > Nfse > InfNfse`),
  **não** o padrão nacional novo hipotetizado antes — schemas bem
  diferentes. O parser processa os dois (ABRASF como caminho principal,
  padrão nacional como fallback ainda não validado).
- NFS-e real **normalmente não tem IBS/CBS ainda** (só ISS) — depende de
  cada prefeitura atualizar seu sistema. Por isso `getInconformes()`
  **exclui NFS-e** da checagem de conformidade (RF-03.1): marcar isso
  como inconformidade geraria falsos positivos sistemáticos enquanto a
  adoção municipal estiver desigual.
- Identificador único: atributo `Id` de `InfNfse` (alfanumérico — **não**
  é uma chave de 44 dígitos como NF-e/CT-e).
- Regime do prestador: campo `OptanteSimplesNacional` ("1"=Simples,
  "2"=não optante/RPA) — mapeamento direto, mais confiável que o CRT.
- `ItemListaServico` é usado no lugar do CFOP para fins de agrupamento/
  relatório (NFS-e não tem CFOP).

## Decisões de schema confirmadas com XML real (CT-e)

- O grupo de impostos chama-se **`<imp>`**, não `<imposto>` (diferente da
  NF-e — a primeira versão deste parser tinha esse erro, corrigido após
  validar com XML real).
- O tomador do serviço (quem paga o frete — relevante para crédito/débito
  de IBS/CBS) **nem sempre é o destinatário da carga**. É resolvido por
  `ide.toma3.toma`: 0=remetente, 1=expedidor, 2=recebedor, 3=destinatário,
  ou por `ide.toma4` quando é uma quinta pessoa. `receiver` no
  FiscalDocument representa esse tomador, não necessariamente `dest`.
- Confirmado: `emit.CRT=1` para Simples Nacional (igual à NF-e). A
  estrutura é a mesma para Lucro Presumido/Real (CRT=3) — só muda o
  regime e a presença do grupo `IBSCBS`.
- Igual à NFS-e: `vTotDFe` só aparece quando o grupo `IBSCBS` está
  presente — sem IBS/CBS, o documento real nem declara esse campo
  (confirmado, não é omissão/erro).
- Não validado ainda: `toma4` e os códigos `toma3=1`/`toma3=2`
  (expedidor/recebedor) — caem no destinatário como aproximação.

## Resumo por tipo de documento

A página de Apuração tem uma seção "Resumo por tipo de documento" (NF-e,
NFC-e, CT-e, NFS-e) com entradas/saídas, valores e crédito/débito
separados por tipo. DANFe não aparece como linha própria — é a
representação impressa da NF-e, não um tipo de XML separado; seus dados
já estão dentro de "NF-e".
