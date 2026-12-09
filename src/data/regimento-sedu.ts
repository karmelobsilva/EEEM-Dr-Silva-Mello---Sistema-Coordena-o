import { ClassificacaoOcorrencia } from '../types/school';

export type RegimentoArtigo = 'Art. 219' | 'Art. 226' | 'Art. 231';

export interface RegimentoItem {
  id: string;
  artigo: RegimentoArtigo;
  inciso: string;
  titulo: string;
  texto: string;
  classificacoesSugeridas: ClassificacaoOcorrencia[];
  medidaSugerida: string;
}

export interface RegimentoMedidaArtigo {
  artigo: string;
  categoria: 'LEVE' | 'GRAVE' | 'INFRACIONAL';
  secao: string;
  caput: string;
  incisos: string[];
  paragrafos: string[];
}

export const ARTIGO_DESCRICOES: Record<
  RegimentoArtigo,
  { titulo: string; caput: string; subtitulo: string; paragrafoUnico?: string }
> = {
  'Art. 219': {
    titulo: 'Art. 219 — Dos Atos Indisciplinares Leves',
    subtitulo:
      'Seção V · Incisos I a XVII · Regimento Escolar EEEM Dr. Silva Mello (2026)',
    caput:
      'As más condutas e/ou atitudes realizadas pelos estudantes que se configuram como atos indisciplinares leves são:',
  },
  'Art. 226': {
    titulo: 'Art. 226 — Dos Atos Indisciplinares Graves',
    subtitulo:
      'Seção VIII · Incisos I a XI · Regimento Escolar EEEM Dr. Silva Mello (2026)',
    caput:
      'As condutas e/ou atitudes realizadas pelos estudantes que se configuram como atos indisciplinares graves são:',
  },
  'Art. 231': {
    titulo: 'Art. 231 — Dos Atos Infracionais',
    subtitulo:
      'Seção XII · Incisos I a XXIII e §§ 1º a 3º · Regimento Escolar EEEM Dr. Silva Mello (2026)',
    caput:
      'As condutas e/ou atitudes realizadas pelos estudantes que se configuram como atos infracionais são:',
    paragrafoUnico:
      '§1º Em conformidade com a Lei Federal nº 13.185/2015, suas alterações ou a que vier a substituí-la, o bullying é definido como intimidação sistemática, ou seja, intencional e repetitiva, sem motivo evidente, que envolve violência física, psicológica ou social, manifestada por meio de atos de humilhação, discriminação, incluindo insultos, ameaças, comentários e apelidos pejorativos, entre outros. §2º O bullying é praticado por um indivíduo ou grupo contra uma ou mais pessoas, com o objetivo de intimidar ou agredir, causando dor e angústia à vítima, em uma relação de desigualdade e/ou desvantagem. §3º O cyberbullying é a manifestação do bullying no ambiente virtual, praticado por meio de tecnologias digitais, como redes sociais, aplicativos de mensagens e outros dispositivos eletrônicos e digitais, envolvendo a prática de atos repetitivos e intencionais de agressão, com o objetivo de intimidar, humilhar ou constranger a vítima.',
  },
};

export const REGIMENTO_MEDIDAS_DISCIPLINARES: RegimentoMedidaArtigo[] = [
  {
    artigo: 'Art. 220 e Art. 221',
    categoria: 'LEVE',
    secao: 'Seção VI — Das Medidas Educativas Disciplinares dos Atos Indisciplinares Leves',
    caput:
      'Art. 220. As medidas educativas disciplinares são ações de caráter educativo que visam à formação e ao desenvolvimento humano integral do estudante, em resposta a comportamentos inadequados praticados por ele ao infringir as normas estabelecidas no Regimento Escolar. Art. 221. As medidas educativas disciplinares aplicáveis aos atos indisciplinares leves são:',
    incisos: [
      'I - advertência verbal; e',
      'II - registro da advertência verbal em instrumento próprio da unidade escolar.',
    ],
    paragrafos: [
      'Art. 220, §1º A escolha da medida educativa disciplinar mais adequada está indissociavelmente vinculada à idade, ao grau de maturidade, à situação de saúde (física e mental), ao histórico disciplinar e à gravidade da atitude inadequada do estudante, priorizando-se sempre a educação, e não a punição.',
      'Art. 220, §2º As medidas educativas disciplinares são intensificadas e/ou acentuadas na medida em que se constata a maior idade do estudante, a partir de seus 18 (dezoito) anos de idade.',
      'Art. 220, §3º Em se tratando de atos indisciplinares leves, o Coordenador Escolar é o profissional da escola responsável por aplicar as medidas educativas disciplinares cabíveis à situação.',
      'Art. 221, §1º Em complemento às medidas disciplinares previstas neste artigo, poderão ser aplicadas atividades pedagógicas complementares.',
      'Art. 221, §2º Tais atividades terão caráter educativo, voltadas à construção da mudança de comportamento, devendo a unidade escolar, assessorada pela SRE, promover palestras.',
      'Art. 221, §3º A natureza das atividades pedagógicas complementares e das palestras deverá ser diretamente relacionada ao ato praticado e ao seu impacto na comunidade escolar.',
      'Art. 221, §4º A aplicação e o acompanhamento dessas atividades e palestras serão de responsabilidade do Coordenador Pedagógico, com anuência do Diretor Escolar, em conjunto com a equipe técnico-pedagógica.',
    ],
  },
  {
    artigo: 'Art. 227',
    categoria: 'GRAVE',
    secao: 'Seção IX — Das Medidas Educativas Disciplinares dos Atos Indisciplinares Graves',
    caput:
      'Art. 227. As medidas educativas disciplinares aplicáveis aos atos indisciplinares graves são:',
    incisos: [
      'I - advertência verbal;',
      'II - registro da advertência verbal em instrumento próprio da unidade escolar; e',
      'III - suspensão de todas as aulas previstas, conforme horário semanal da turma, no período máximo de 02 (dois) dias letivos.',
    ],
    paragrafos: [
      '§1º A suspensão de que trata o inciso III deste artigo, conforme já explicitado, deverá ser cumprida dentro das dependências da unidade escolar.',
      '§2º Em complemento às medidas disciplinares previstas neste artigo, poderão ser aplicadas atividades pedagógicas complementares.',
      '§3º Tais atividades terão caráter educativo, voltadas à construção da mudança de comportamento, devendo a unidade escolar, assessorada pela SRE, promover palestras.',
      '§4º A natureza das atividades pedagógicas complementares e palestras deverá ser diretamente relacionada ao ato praticado e ao seu impacto na comunidade escolar.',
    ],
  },
  {
    artigo: 'Art. 232',
    categoria: 'INFRACIONAL',
    secao: 'Seção XIII — Das Medidas Educativas Disciplinares dos Atos Infracionais',
    caput:
      'Art. 232. As medidas educativas disciplinares aplicáveis aos atos infracionais são:',
    incisos: [
      'I - suspensão de todas as aulas previstas, conforme horário semanal da turma, por um período de 05 (cinco) dias letivos, com o cumprimento de todas as atividades de aprendizagem, incluindo as avaliativas, nas dependências da unidade escolar pública estadual; e',
      'II - transferência compulsória para outra unidade escolar, após esgotadas todas as outras medidas educativas disciplinares de integração do estudante na escola em que se encontra matriculado, podendo ser impreterivelmente aplicada mediante a materialização de risco à integridade física do estudante ou de outras pessoas no ambiente escolar.',
    ],
    paragrafos: [
      '§1º A suspensão de 05 (cinco) dias letivos será aplicada pelo Diretor Escolar, independentemente da aplicação ou não da transferência compulsória pelo Conselho de Escola da unidade escolar.',
      '§2º No período de cumprimento da suspensão de 05 (cinco) dias letivos, o Diretor Escolar poderá aplicar a estratégia educativa de mudança de turno antes da efetivação da transferência compulsória.',
      '§3º A suspensão de que trata o inciso I deste artigo, conforme já explicitado, deverá ser cumprida dentro das dependências da unidade escolar.',
      '§4º A transferência compulsória somente ocorrerá em caso de reincidência de ato infracional, aplicado o § 1º deste artigo, devendo ser encaminhada para análise do Conselho de Escola e providenciada uma vaga pelo Diretor da escola de origem, junto à SRE, para uma escola de destino, com intuito de assegurar o direito à educação previsto na Constituição Federal.',
      '§5º Em se tratando de ato infracional, independente da aplicação ou não da transferência compulsória, deverão ser adotadas as seguintes providências: I - registro de Boletim de Ocorrência/Boletim Unificado da Polícia Civil; II - convocação, por telefone ou e-mail, da Companhia Independente de Polícia Escolar - CIPE/SEDU; III - comunicação à família e/ou ao representante legal do estudante; e IV - convocação da família e/ou do representante legal do estudante para reunião presencial com a CIPE/SEDU (ou, quando se tratar de unidade escolar não contemplada pela CIPE/SEDU, a Polícia Militar), com observância ao § 1º do art. 280 desta Diretriz Regimental Comum e, se possível, encaminhamento para análise do Conselho de Escola.',
    ],
  },
];

export const REGIMENTO_SEDU_ES: RegimentoItem[] = [
  // ============================================================================
  // ART. 219 — ATOS INDISCIPLINARES LEVES (INCISOS I a XVII)
  // ============================================================================
  {
    id: 'art219-I',
    artigo: 'Art. 219',
    inciso: 'I',
    titulo: 'Chegar atrasado às aulas',
    texto: 'chegar atrasado às aulas;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal e registro em instrumento próprio da unidade escolar (Art. 221, I e II).',
  },
  {
    id: 'art219-II',
    artigo: 'Art. 219',
    inciso: 'II',
    titulo: 'Trajar-se sem o uniforme escolar',
    texto: 'trajar-se sem o uniforme escolar;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, registro e Termo de Compromisso com a família (Art. 221).',
  },
  {
    id: 'art219-III',
    artigo: 'Art. 219',
    inciso: 'III',
    titulo: 'Acesso ou permanência em locais restritos',
    texto: 'ter acesso, circular ou permanecer em locais restritos do prédio escolar;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Condução individual à coordenação, advertência verbal e registro em instrumento próprio (Art. 221 e Art. 223).',
  },
  {
    id: 'art219-IV',
    artigo: 'Art. 219',
    inciso: 'IV',
    titulo: 'Ausência das aulas ou prédio escolar sem autorização',
    texto:
      'ausentar-se das aulas ou dos prédios escolares sem justificativa prévia e autorização da equipe técnico-pedagógica da unidade escolar;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, registro em instrumento próprio e comunicação imediata à família (Art. 221 e Art. 223).',
  },
  {
    id: 'art219-V',
    artigo: 'Art. 219',
    inciso: 'V',
    titulo: 'Uso de dispositivos digitais para fins não pedagógicos',
    texto:
      'usar dispositivos digitais pessoais para outros fins que não pedagógicos em qualquer rotina escolar, recreio ou intervalos entre aulas, inclusive em sala de aula e demais ambientes de aprendizagem;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, registro em instrumento próprio e estudo do Regimento Escolar (Art. 221 e Art. 223).',
  },
  {
    id: 'art219-VI',
    artigo: 'Art. 219',
    inciso: 'VI',
    titulo: 'Jogar papel no chão',
    texto: 'jogar papel no chão em qualquer dependência da unidade escolar;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal e atividade pedagógica educativa relacionada ao zelo pelo ambiente (Art. 221).',
  },
  {
    id: 'art219-VII',
    artigo: 'Art. 219',
    inciso: 'VII',
    titulo: 'Atrapalhar o estudo dos colegas com brincadeiras',
    texto: 'atrapalhar o estudo dos colegas com brincadeiras;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal e registro em instrumento próprio pelo Coordenador Escolar (Art. 221).',
  },
  {
    id: 'art219-VIII',
    artigo: 'Art. 219',
    inciso: 'VIII',
    titulo: 'Interromper com frequência o andamento das aulas',
    texto: 'interromper com frequência o bom andamento das aulas;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, registro e comunicação à família/responsável legal (Art. 221 e Art. 223).',
  },
  {
    id: 'art219-IX',
    artigo: 'Art. 219',
    inciso: 'IX',
    titulo: 'Deixar de cumprir atividades ocupando-se de atividade alheia',
    texto:
      'deixar de cumprir com as atividades escolares, ocupando-se, durante a aula, de qualquer atividade alheia;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, registro e acompanhamento pedagógico complementar (Art. 221).',
  },
  {
    id: 'art219-X',
    artigo: 'Art. 219',
    inciso: 'X',
    titulo: 'Uso de celular/dispositivos durante aulas ou nos corredores',
    texto:
      'usar telefone celular e/ou outros dispositivos digitais sem fins pedagógicos durante as aulas, ausentando-se inadvertidamente para atendê-los ou manuseá-los nos corredores da unidade escolar;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, registro em instrumento próprio e comunicação à família (Art. 221 e Art. 223).',
  },
  {
    id: 'art219-XI',
    artigo: 'Art. 219',
    inciso: 'XI',
    titulo: 'Namorar nas dependências da unidade escolar',
    texto: 'namorar nas dependências da unidade escolar;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal sem constrangimento e registro em instrumento próprio (Art. 221 e Art. 223).',
  },
  {
    id: 'art219-XII',
    artigo: 'Art. 219',
    inciso: 'XII',
    titulo: 'Uso de bonés, óculos escuros e acessórios que impeçam identificação',
    texto:
      'usar bonés, óculos escuros e demais acessórios que impeçam sua identificação e proteção no ambiente escolar;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal e registro em instrumento próprio pelo Coordenador Escolar (Art. 221).',
  },
  {
    id: 'art219-XIII',
    artigo: 'Art. 219',
    inciso: 'XIII',
    titulo: 'Estimular colegas à desobediência às normas regimentais',
    texto:
      'estimular colegas à desobediência ou ao desrespeito às normas regimentais da unidade escolar;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, registro, estudo do Regimento e comunicação à família (Art. 221 e Art. 223).',
  },
  {
    id: 'art219-XIV',
    artigo: 'Art. 219',
    inciso: 'XIV',
    titulo: 'Coletas, sorteios, vendas ou campanhas usando nome da escola',
    texto:
      'promover e realizar coletas ou subscrições, sorteios, excursões, jogos, listas de pedidos, vendas ou campanhas de qualquer natureza, utilizando o nome da unidade escolar para esses fins impróprios;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, registro e comunicação imediata à família e Direção Escolar (Art. 221 e Art. 223).',
  },
  {
    id: 'art219-XV',
    artigo: 'Art. 219',
    inciso: 'XV',
    titulo: 'Exposição indevida de dados pessoais ou credenciais sem dolo',
    texto:
      'utilizar os recursos digitais que lhe forem disponibilizados de forma a expor indevidamente dados pessoais, incluindo credenciais de acesso a sistemas e plataformas digitais, próprios ou de terceiros, ainda que sem dolo;',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, atividade pedagógica sobre LGPD e registro em instrumento próprio (Art. 221).',
  },
  {
    id: 'art219-XVI',
    artigo: 'Art. 219',
    inciso: 'XVI',
    titulo: 'Compartilhamento de imagem, áudio ou vídeo sem consentimento (sem intenção de ofender)',
    texto:
      'criar, compartilhar ou disseminar, em qualquer meio e sem intenção de ofender, imagens, áudios, vídeos ou dados pessoais de qualquer membro da comunidade escolar, sem o consentimento da pessoa envolvida; e',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, orientação sobre direitos de imagem/LGPD e comunicação à família (Art. 221 e Art. 223).',
  },
  {
    id: 'art219-XVII',
    artigo: 'Art. 219',
    inciso: 'XVII',
    titulo: 'Comercialização ou distribuição de produtos no ambiente escolar',
    texto:
      'comercializar, vender, ofertar ou distribuir produtos, serviços, alimentos ou bebidas no ambiente escolar.',
    classificacoesSugeridas: ['LEVE'],
    medidaSugerida:
      'Advertência verbal, registro em instrumento próprio e comunicação à família (Art. 221 e Art. 223).',
  },

  // ============================================================================
  // ART. 226 — ATOS INDISCIPLINARES GRAVES (INCISOS I a XI)
  // ============================================================================
  {
    id: 'art226-I',
    artigo: 'Art. 226',
    inciso: 'I',
    titulo: 'Perturbar o processo educativo (barulho excessivo, gritaria e algazarra)',
    texto:
      'comportar-se de maneira a perturbar o processo educativo, como, por exemplo, fazendo barulho excessivo (gritaria e a algazarra) em sala de aula, na biblioteca, nos laboratórios, nas áreas de convivência, nos corredores e demais espaços da escola;',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Advertência verbal, registro em instrumento próprio e suspensão das aulas (máx. 02 dias letivos na escola), com comunicação à família (Art. 227).',
  },
  {
    id: 'art226-II',
    artigo: 'Art. 226',
    inciso: 'II',
    titulo: 'Desrespeitar ou afrontar equipe técnico-pedagógica e terceirizada',
    texto:
      'desrespeitar ou afrontar a equipe técnico-pedagógica e a equipe terceirizada da escola;',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Advertência verbal, registro formal, suspensão das aulas (máx. 02 dias letivos na escola) e convocação da família (Art. 227).',
  },
  {
    id: 'art226-III',
    artigo: 'Art. 226',
    inciso: 'III',
    titulo: 'Provocar desordem no âmbito escolar e entorno',
    texto:
      'provocar desordem de qualquer natureza no âmbito da unidade escolar e em seu entorno;',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Advertência verbal, registro formal e suspensão das aulas (máx. 02 dias letivos na escola) com presença da família (Art. 227).',
  },
  {
    id: 'art226-IV',
    artigo: 'Art. 226',
    inciso: 'IV',
    titulo: 'Comparecer à escola sob efeito de substâncias nocivas',
    texto:
      'comparecer à escola sob efeito de substâncias nocivas à saúde e à convivência social;',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Acolhimento, convocação imediata da família, registro formal e medidas educativas do Art. 227.',
  },
  {
    id: 'art226-V',
    artigo: 'Art. 226',
    inciso: 'V',
    titulo: 'Consumir/usar cigarros eletrônicos (vape), álcool ou drogas',
    texto:
      'consumir e/ou usar dispositivos eletrônicos (como cigarros eletrônicos, vape, vape pens, dab pens, mods, pod-mods, produtos híbridos) para fumar, bebidas alcoólicas, cigarros e outras drogas lícitas ou entorpecentes nas dependências da unidade escolar;',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Registro formal, convocação imediata da família, atividades educativas e suspensão de até 02 dias letivos na escola (Art. 227).',
  },
  {
    id: 'art226-VI',
    artigo: 'Art. 226',
    inciso: 'VI',
    titulo: 'Expor ou distribuir materiais que violem normas da SEDU ou escola',
    texto:
      'expor ou distribuir materiais dentro da unidade escolar que violem as normas ou políticas oficialmente definidas pela SEDU ou pela escola;',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Advertência verbal, registro em instrumento próprio, convocação da família e suspensão de até 02 dias letivos (Art. 227).',
  },
  {
    id: 'art226-VII',
    artigo: 'Art. 226',
    inciso: 'VII',
    titulo: 'Plagiar trabalhos escolares ou conteúdos',
    texto:
      'plagiar, ou seja, apropriar-se do trabalho de outro e utilizá-lo como se fosse seu, sem dar o devido crédito e fazer menção ao autor, como no caso de cópia de trabalhos de outros estudantes ou de conteúdos divulgados pela internet ou por qualquer outra fonte de conhecimento;',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Registro formal, atividades pedagógicas complementares sobre ética acadêmica e comunicação aos responsáveis (Art. 227).',
  },
  {
    id: 'art226-VIII',
    artigo: 'Art. 226',
    inciso: 'VIII',
    titulo: 'Criar ou disseminar dolosamente imagens, áudios, vídeos ou dados',
    texto:
      'criar, compartilhar ou disseminar, em qualquer meio e de forma dolosa, imagens, áudios, vídeos ou dados pessoais de qualquer membro da comunidade escolar;',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Registro formal, suspensão de até 02 dias letivos na escola, convocação da família e observância à LGPD (Art. 227).',
  },
  {
    id: 'art226-IX',
    artigo: 'Art. 226',
    inciso: 'IX',
    titulo: 'Acessar, alterar, subtrair ou destruir dados e registros escolares',
    texto:
      'acessar, alterar, subtrair ou destruir dados pessoais e registros escolares, seus ou de terceiros, de forma não autorizada, utilizando-se de credenciais de outrem ou de qualquer outro meio ilícito;',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Registro formal, suspensão de até 02 dias letivos na escola e convocação imediata dos responsáveis (Art. 227).',
  },
  {
    id: 'art226-X',
    artigo: 'Art. 226',
    inciso: 'X',
    titulo: 'Divulgar publicamente dados pessoais causando exposição indevida',
    texto:
      'divulgar publicamente, em redes sociais abertas, aplicativos de mensagens ou qualquer outro meio de amplo alcance, dados pessoais ou dados pessoais sensíveis de qualquer membro da comunidade escolar, causando-lhe exposição indevida que possa resultar em constrangimento, dano moral ou violação de direitos; e',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Registro formal, convocação da família, suspensão de até 02 dias letivos e proteção de dados (Art. 227).',
  },
  {
    id: 'art226-XI',
    artigo: 'Art. 226',
    inciso: 'XI',
    titulo: 'Portar materiais pornográficos físicos ou digitais',
    texto:
      'portar livros, revistas, fotografias ou outros materiais pornográficos, físicos ou digitais, dentro da unidade escolar.',
    classificacoesSugeridas: ['GRAVE'],
    medidaSugerida:
      'Advertência verbal, registro formal, suspensão de até 02 dias letivos na escola e convocação da família (Art. 227).',
  },

  // ============================================================================
  // ART. 231 — ATOS INFRACIONAIS (INCISOS I a XXIII)
  // ============================================================================
  {
    id: 'art231-I',
    artigo: 'Art. 231',
    inciso: 'I',
    titulo: 'Ameaçar, intimidar ou agredir fisicamente membro da comunidade escolar',
    texto:
      'ameaçar, intimidar ou agredir fisicamente qualquer membro da comunidade escolar;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola (Diretor Escolar), Boletim de Ocorrência, acionamento da CIPE/SEDU, Conselho Tutelar e convocação da família (Art. 232).',
  },
  {
    id: 'art231-II',
    artigo: 'Art. 231',
    inciso: 'II',
    titulo: 'Desacatar a equipe técnico-pedagógica e a equipe terceirizada',
    texto: 'desacatar a equipe técnico-pedagógica e a equipe terceirizada da escola;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, acionamento da CIPE/SEDU e reunião presencial com a família (Art. 232).',
  },
  {
    id: 'art231-III',
    artigo: 'Art. 231',
    inciso: 'III',
    titulo: 'Divulgação de imagens/dados causando intimidação, humilhação ou ofensa',
    texto:
      'criar, compartilhar ou disseminar, por qualquer meio, imagens, áudios, vídeos ou quaisquer outros dados pessoais de membros da comunidade escolar, causando intimidação, humilhação, constrangimento, ofensa ou ridicularização, violando ou restringindo seus direitos;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU, Conselho Tutelar e convocação da família (Art. 232).',
  },
  {
    id: 'art231-IV',
    artigo: 'Art. 231',
    inciso: 'IV',
    titulo: 'Praticar bullying e/ou cyberbullying',
    texto: 'praticar bullying e/ou cyberbullying na unidade escolar ou em razão dela;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU, Conselho Tutelar e encaminhamento ao Conselho de Escola em reincidência (Art. 232).',
  },
  {
    id: 'art231-V',
    artigo: 'Art. 231',
    inciso: 'V',
    titulo: 'Insultos, ameaças ou palavras racistas ou preconceituosas',
    texto:
      'empregar gestos ou expressões verbais que impliquem insultos ou ameaças a terceiros, incluindo hostilidade ou intimidação, mediante o uso de palavras racistas ou preconceituosas;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e convocação da família (Art. 232).',
  },
  {
    id: 'art231-VI',
    artigo: 'Art. 231',
    inciso: 'VI',
    titulo: 'Comentários ou condutas de conotação sexual agressiva ou ofensiva',
    texto:
      'emitir comentários ou insinuações de conotação sexual agressiva ou desrespeitosa, ou apresentar qualquer conduta de natureza sexualmente ofensiva;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU, Conselho Tutelar e reunião presencial com a família (Art. 232).',
  },
  {
    id: 'art231-VII',
    artigo: 'Art. 231',
    inciso: 'VII',
    titulo: 'Exibir ou distribuir material difamatório, pornográfico, racista ou preconceituoso',
    texto:
      'exibir filmagem, fotografia, gravação sonora ou distribuir textos, literatura ou materiais difamatórios, pornográficos, racistas ou preconceituosos contra segmentos da comunidade escolar (colegas, família e/ou representante legal do estudante, equipe técnico-pedagógica e demais funcionários) em ambientes físicos ou virtuais (on-line ou off-line);',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e encaminhamentos do Art. 232, §5º.',
  },
  {
    id: 'art231-VIII',
    artigo: 'Art. 231',
    inciso: 'VIII',
    titulo: 'Vender ou expor à venda material pornográfico envolvendo criança/adolescente',
    texto:
      'vender ou expor à venda fotografias, vídeos ou outros registros que contenham cenas de sexo explícito ou pornográficas envolvendo criança ou adolescente;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Acionamento imediato da Polícia Civil (Boletim de Ocorrência), CIPE/SEDU, Conselho Tutelar, Ministério Público e suspensão de 05 dias letivos / transferência compulsória (Art. 232).',
  },
  {
    id: 'art231-IX',
    artigo: 'Art. 231',
    inciso: 'IX',
    titulo: 'Divulgar ou transmitir cena de sexo explícito envolvendo criança/adolescente',
    texto:
      'oferecer, trocar, disponibilizar, transmitir, distribuir, publicar ou divulgar, por qualquer meio, inclusive por sistemas de informática ou telemáticos, fotografias, vídeos ou outros registros que contenham cena de sexo explícito ou pornográficas envolvendo criança ou adolescente;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Acionamento imediato da Polícia Civil, CIPE/SEDU, Conselho Tutelar e suspensão de 05 dias letivos / análise de transferência compulsória (Art. 232).',
  },
  {
    id: 'art231-X',
    artigo: 'Art. 231',
    inciso: 'X',
    titulo: 'Aliciar, assediar ou constranger criança para ato libidinoso',
    texto:
      'aliciar, assediar, instigar ou constranger, por qualquer meio de comunicação, criança, com o fim de praticar ato libidinoso;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Boletim de Ocorrência imediato, CIPE/SEDU, Conselho Tutelar, suspensão de 05 dias letivos e encaminhamento ao Conselho de Escola (Art. 232).',
  },
  {
    id: 'art231-XI',
    artigo: 'Art. 231',
    inciso: 'XI',
    titulo: 'Participar, estimular ou organizar violência grupal ou generalizada',
    texto: 'participar, estimular ou organizar incidentes de violência grupal ou generalizada;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e convocação da família (Art. 232).',
  },
  {
    id: 'art231-XII',
    artigo: 'Art. 231',
    inciso: 'XII',
    titulo: 'Danificar ou destruir equipamentos, materiais ou instalações',
    texto: 'danificar ou destruir equipamentos, materiais ou instalações da unidade escolar;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e responsabilização por danos (Art. 232).',
  },
  {
    id: 'art231-XIII',
    artigo: 'Art. 231',
    inciso: 'XIII',
    titulo: 'Escrever, rabiscar ou marcar paredes, mobiliário e espaços escolares',
    texto:
      'escrever, rabiscar ou produzir marcas em paredes, mesas, materiais pedagógicos, vidraças, portas, quadras de esportes ou em qualquer lugar da unidade escolar;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e reparação do dano (Art. 232).',
  },
  {
    id: 'art231-XIV',
    artigo: 'Art. 231',
    inciso: 'XIV',
    titulo: 'Incentivar ou participar de atos de vandalismo',
    texto:
      'incentivar ou participar de atos de vandalismo que provoquem danos intencionais a equipamentos, materiais, instalações da escola ou a pertences da equipe técnico-pedagógica, dos estudantes ou de terceiros;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e reunião presencial com a família (Art. 232).',
  },
  {
    id: 'art231-XV',
    artigo: 'Art. 231',
    inciso: 'XV',
    titulo: 'Distribuir, vender ou entregar cigarros eletrônicos, álcool ou drogas',
    texto:
      'distribuir, vender ou entregar dispositivos eletrônicos (como cigarros eletrônicos, vape, vape pens, dab pens, mods, pod-mods, produtos híbridos) para fumar, bebidas alcoólicas, cigarros e outras drogas lícitas ou entorpecentes em qualquer dependência da unidade escolar;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU, Conselho Tutelar e convocação da família (Art. 232).',
  },
  {
    id: 'art231-XVI',
    artigo: 'Art. 231',
    inciso: 'XVI',
    titulo: 'Portar, facilitar ingresso ou utilizar arma, explosivos ou objetos contundentes',
    texto:
      'portar, facilitar o ingresso ou utilizar qualquer tipo de arma, explosivos ou objetos contundentes que atentem contra a integridade física de toda a comunidade escolar e de terceiros;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Acionamento imediato de Boletim de Ocorrência, CIPE/SEDU, Conselho Tutelar, suspensão de 05 dias letivos e análise de transferência compulsória por risco à integridade física (Art. 232).',
  },
  {
    id: 'art231-XVII',
    artigo: 'Art. 231',
    inciso: 'XVII',
    titulo: 'Intimidar o ambiente escolar com ameaça de bomba ou comunicações falsas',
    texto:
      'intimidar o ambiente escolar com ameaça de natureza ilegal, inclusive ameaças de bomba ou artefatos explosivos e/ou comunicações falsas;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Protocolo de segurança, Boletim de Ocorrência, CIPE/SEDU, suspensão de 05 dias letivos e reunião presencial com a família (Art. 232).',
  },
  {
    id: 'art231-XVIII',
    artigo: 'Art. 231',
    inciso: 'XVIII',
    titulo: 'Apropriar-se ou subtrair objetos de terceiros sem autorização',
    texto:
      'apropriar-se de objetos que pertencentes a outra pessoa ou subtraí-los sob ameaça ou sem a devida autorização do proprietário;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e convocação da família (Art. 232).',
  },
  {
    id: 'art231-XIX',
    artigo: 'Art. 231',
    inciso: 'XIX',
    titulo: 'Risco de lesões por conduta imprudente ou uso inadequado de objetos',
    texto:
      'produzir ou colaborar para o risco de lesões em integrantes da comunidade escolar, resultantes de condutas imprudentes ou da utilização inadequada de objetos cotidianos que podem causar danos físicos, como isqueiros, fivelas de cinto, guarda-chuvas, braceletes ou similares;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e reunião presencial com a família (Art. 232).',
  },
  {
    id: 'art231-XX',
    artigo: 'Art. 231',
    inciso: 'XX',
    titulo: 'Criar perfis falsos ou montagens difamatórias com dados/imagens',
    texto:
      'utilizar dados ou imagens de qualquer membro da comunidade escolar para criar perfis falsos, montagens difamatórias ou qualquer conteúdo fraudulento com a finalidade de prejudicar a honra ou a imagem da pessoa;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e proteção de dados conforme LGPD (Art. 232).',
  },
  {
    id: 'art231-XXI',
    artigo: 'Art. 231',
    inciso: 'XXI',
    titulo: 'Danificar ou adulterar registros e documentos escolares',
    texto:
      'danificar ou adulterar registros e documentos escolares, por qualquer método, inclusive por meio de computadores ou outros meios eletrônicos;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e apuração formal pela Direção Escolar (Art. 232).',
  },
  {
    id: 'art231-XXII',
    artigo: 'Art. 231',
    inciso: 'XXII',
    titulo: 'Ativar injustificadamente alarmes de incêndio ou segurança',
    texto:
      'ativar, injustificadamente, alarmes de incêndio ou qualquer outro dispositivo de segurança da escola;',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU e convocação da família (Art. 232).',
  },
  {
    id: 'art231-XXIII',
    artigo: 'Art. 231',
    inciso: 'XXIII',
    titulo: 'Qualquer conduta proibida que viole Constituição, ECA ou Código Penal',
    texto:
      'apresentar qualquer conduta proibida que viole sobretudo a Constituição Federal, a Constituição Estadual, o Estatuto da Criança e do Adolescente ou o Código Penal.',
    classificacoesSugeridas: ['INFRACIONAL'],
    medidaSugerida:
      'Suspensão de 05 dias letivos na escola, Boletim de Ocorrência, CIPE/SEDU, Conselho Tutelar e encaminhamento ao Conselho de Escola em reincidência (Art. 232).',
  },
];

export function filterRegimentoByClassificacao(
  classificacao: ClassificacaoOcorrencia | 'TODAS'
): RegimentoItem[] {
  if (classificacao === 'TODAS') return REGIMENTO_SEDU_ES;
  return REGIMENTO_SEDU_ES.filter((item) =>
    item.classificacoesSugeridas.includes(classificacao)
  );
}

export function searchRegimento(query: string): RegimentoItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return REGIMENTO_SEDU_ES;
  return REGIMENTO_SEDU_ES.filter(
    (item) =>
      item.artigo.toLowerCase().includes(q) ||
      item.inciso.toLowerCase().includes(q) ||
      item.titulo.toLowerCase().includes(q) ||
      item.texto.toLowerCase().includes(q) ||
      item.medidaSugerida.toLowerCase().includes(q)
  );
}
