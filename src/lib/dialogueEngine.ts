/**
 * dialogueEngine.ts — 線形ノベル対話エンジン
 *
 * プレイヤーは選択肢を持たず、「次へ」ボタンで会話を進める。
 * 会話を通じて依頼の内容・背景が自然に明らかになる。
 * Phase 1 追加: 納品後の依頼人反応会話（結果グレードによる分岐）
 */

export type Speaker = 'narrator' | 'gard' | '錬金術師' | 'nara' | 'merchant' | 'hans' | 'leo'

/** 立ち絵で表示できるキャラクター（ノード単位の切り替え用） */
export type CharId = 'gard' | 'nara' | 'hans' | 'leo'
export type Mood = 'neutral' | 'sad' | 'tense' | 'hopeful' | 'analytical' | 'angry' | 'grateful' | 'disappointed'

export const MOOD_EMOJI: Record<Mood, string> = {
  neutral: '😐',
  sad: '😔',
  tense: '😤',
  hopeful: '🙂',
  analytical: '🤔',
  angry: '😡',
  grateful: '😊',
  disappointed: '😞',
}

export const MOOD_COLOR: Record<Mood, string> = {
  neutral: '#7a8a9a',
  sad: '#7090b8',
  tense: '#f87171',
  hopeful: '#65e6ad',
  analytical: '#8bcfef',
  angry: '#f87171',
  grateful: '#4ade80',
  disappointed: '#facc15',
}

export type DialogueNode = {
  id: string
  speaker: Speaker
  speakerName: string
  text: string
  mood: Mood
  nextNodeId: string | null
  /** このノードで表示する立ち絵（省略時は話者から決まる。narrator/錬金術師は現在の立ち絵を維持） */
  char?: CharId
}

/** エピソード1 本編会話 */
export const ep01Story: Record<string, DialogueNode> = {
  s01: {
    id: 's01',
    speaker: 'narrator',
    speakerName: '——',
    text: '砂塵舞う荒野の端、日が傾きかけた頃。\n旅の錬金術師の仮設テントに、夕風が吹き込んだ。\n試薬の匂いと、遠い焚き火の煙の匂いが混ざる。',
    mood: 'neutral',
    nextNodeId: 's02',
  },
  s02: {
    id: 's02',
    speaker: 'narrator',
    speakerName: '——',
    text: '入り口の布を分けて、大柄な影が差し込んだ。\n鍛冶師と分かる革エプロン、傷だらけの両手。\n胸の前に、布に包まれた細長い何かを抱えている。',
    mood: 'neutral',
    nextNodeId: 's03',
  },
  s03: {
    id: 's03',
    speaker: 'gard',
    speakerName: 'ガルド',
    text: '「……やっている、か。\n旅の錬金術師というのは、あんたのことか。」',
    mood: 'neutral',
    nextNodeId: 's04',
  },
  s04: {
    id: 's04',
    speaker: 'narrator',
    speakerName: '——',
    text: '男の目が、棚に並んだ試薬瓶をゆっくりと眺めた。\n疑いと、かすかな期待が混ざった視線だった。\n私は手を止め、椅子を勧めた。男は座らなかった。',
    mood: 'tense',
    nextNodeId: 's05',
  },
  s05: {
    id: 's05',
    speaker: 'gard',
    speakerName: 'ガルド',
    text: '「頼みがある。これを見てほしい。」\n\n男が布をほどくと、黒ずんだ長剣が現れた。\n刃全体が、厚い腐食の膜に覆われている。\n本来の金属光沢は、まったく見えなかった。',
    mood: 'sad',
    nextNodeId: 's06',
  },
  s06: {
    id: 's06',
    speaker: '錬金術師',
    speakerName: '（錬金術師）',
    text: '剣を手に取った。\n\n表面の腐食は二層になっている。\n上層に黒い酸化物——Fe₃O₄、いわゆる黒錆。',
    mood: 'analytical',
    nextNodeId: 's06b',
  },
  s06b: {
    id: 's06b',
    speaker: '錬金術師',
    speakerName: '（錬金術師）',
    text: '下層には、白灰色の塩化物錆が見える。\n\n……塩分を含んだ環境で長期間さらされた証だ。',
    mood: 'analytical',
    nextNodeId: 's07',
  },
  s07: {
    id: 's07',
    speaker: 'gard',
    speakerName: 'ガルド',
    text: '「親父の形見だ。\n若い頃、港町シルトハーフェンの鍛冶場で働いていたと聞いた。\n死んで初めて、荷物の中からこれが出てきた。」\n\n男の声が、わずかに震えた。',
    mood: 'sad',
    nextNodeId: 's08',
  },
  s08: {
    id: 's08',
    speaker: '錬金術師',
    speakerName: '（錬金術師）',
    text: '——港町。海塩にさらされた鉄に特有の腐食だ。\n\nFe₃O₄とFeCl₂の複合構造。\n塩酸を使えば塩化物錆を悪化させる危険がある。',
    mood: 'analytical',
    nextNodeId: 's08b',
  },
  s08b: {
    id: 's08b',
    speaker: '錬金術師',
    speakerName: '（錬金術師）',
    text: 'リン酸なら金属母材を傷めず、両方の錆に対処できる。\n\n……できる。やってみる価値はある。',
    mood: 'analytical',
    nextNodeId: 's09',
  },
  s09: {
    id: 's09',
    speaker: 'gard',
    speakerName: 'ガルド',
    text: '「……あんたに任せたい。なんとかなるか。」\n\n男の目に、初めてまっすぐな期待の色が見えた。',
    mood: 'hopeful',
    nextNodeId: 's10',
  },
  s10: {
    id: 's10',
    speaker: 'narrator',
    speakerName: '——',
    text: '「やってみましょう。」\n\n私は試薬棚の前に立ち、道具を並べ始めた。\nガルドは無言で、テントの隅に腰を下ろした。',
    mood: 'neutral',
    nextNodeId: null,
  },
}

/** 納品後・依頼人の反応会話（結果グレード別分岐） */
export const ep01PostDelivery: Record<string, Record<string, DialogueNode>> = {
  // PERFECT: 完全修復
  PERFECT: {
    pd01: {
      id: 'pd01',
      speaker: 'gard',
      speakerName: 'ガルド',
      text: '剣を受け取った瞬間、ガルドの目が見開かれた。\n\n「……嘘だろ。これ、本当に同じ剣か？」\n\n彼は刃を光にかざし、しばらく言葉を失っていた。\n黒い膜は跡形もなく、鋼本来の輝きが鮮やかに蘇っている。',
      mood: 'grateful',
      nextNodeId: 'pd02',
    },
    pd02: {
      id: 'pd02',
      speaker: 'gard',
      speakerName: 'ガルド',
      text: '「親父の顔が、刃に映っている。……ありがとう。\n本当に、ありがとう。」\n\n鍛冶師の目に、光るものが見えた。\n重い布で丁寧に剣を包み直す指先が、わずかに震えている。',
      mood: 'grateful',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ガルドは深く頭を下げ、報酬の袋をテーブルに置いた。\n\n「また、何かあったら頼む。\n次はもっといい酒でも持ってくるよ。」\n\n夕闇の中、満足げな足取りでテントを後にする背中が、来たときよりもずっと軽やかに見えた。',
      mood: 'neutral',
      nextNodeId: null,
    },
  },
  // GOOD: 良好な修復
  GOOD: {
    pd01: {
      id: 'pd01',
      speaker: 'gard',
      speakerName: 'ガルド',
      text: '剣を受け取り、ガルドは刃先から根元まで念入りに眺めた。\n\n「……おお。大分違うな。\nこれなら実戦で使える。」\n\nわずかに残った薄い痕跡を指でなぞりながら、彼は頷いた。',
      mood: 'hopeful',
      nextNodeId: 'pd02',
    },
    pd02: {
      id: 'pd02',
      speaker: 'gard',
      speakerName: 'ガルド',
      text: '「完璧じゃないが……これだけ戻れば上等だ。助かった。\n親父も、これなら納得するだろう。」',
      mood: 'grateful',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ガルドは報酬を払い、剣を大切そうに布で包んだ。\n\n「また頼むかもしれない。\nその時は、よろしく。」\n\n背中を向けた彼の歩みには、安堵の色が滲んでいた。',
      mood: 'neutral',
      nextNodeId: null,
    },
  },
  // PARTIAL: 修復不完全
  PARTIAL: {
    pd01: {
      id: 'pd01',
      speaker: 'gard',
      speakerName: 'ガルド',
      text: '剣を手に取ったガルドの眉が、わずかに寄った。\n\n「……まあ、マシにはなってる。\nだが、まだ深いところの錆が残ってるな。」\n\n彼は刃の根元付近、まだ黒ずんだ部分を指で示した。',
      mood: 'disappointed',
      nextNodeId: 'pd02',
    },
    pd02: {
      id: 'pd02',
      speaker: 'gard',
      speakerName: 'ガルド',
      text: '「これじゃ、またすぐ錆び戻る。\n……もう一回、やり直せるか？」\n\n声に責める色はないが、期待していた分だけ落胩も滲んでいる。',
      mood: 'disappointed',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ガルドは渋々報酬を払い、剣を布に包んだ。\n\n「……また来る。次は頼むぞ。」\n\nその言葉には、突き放すような、しかし信頼を捨てきれない複雑な響きがあった。',
      mood: 'neutral',
      nextNodeId: null,
    },
  },
  // DAMAGED / FAILED: 失敗・事故
  DAMAGED: {
    pd01: {
      id: 'pd01',
      speaker: 'gard',
      speakerName: 'ガルド',
      text: '剣を見た瞬間、ガルドの表情が凍りついた。\n\n「……何をしてくれた……！\nこれじゃ、親父の形見が、台無しだ！」',
      mood: 'angry',
      nextNodeId: 'pd01b',
    },
    pd01b: {
      id: 'pd01b',
      speaker: 'gard',
      speakerName: 'ガルド',
      text: '刃の表面は白く荒れ、エッジは丸まっている。\n処理液が腐食だけでなく、金属母材まで攻撃してしまったのだ。',
      mood: 'angry',
      nextNodeId: 'pd02',
    },
    pd02: {
      id: 'pd02',
      speaker: 'gard',
      speakerName: 'ガルド',
      text: '「弁償なんてできるわけねえだろ！\nこれは……金でどうなるもんじゃねえ！」\n\n激昂した彼の手が、テーブルを叩く。\nテントの中に、重苦しい沈黙が降りた。',
      mood: 'angry',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ガルドは報酬を置かず、剣を乱暴に布で包んで立ち去った。\n\nテントの入り口で、彼は振り向かずに言った。',
      mood: 'neutral',
      nextNodeId: 'pd03b',
    },
    pd03b: {
      id: 'pd03b',
      speaker: 'narrator',
      speakerName: '——',
      text: '「……二度と、顔も見せねえ方がいい。」\n\n砂塵の中に消えていく背中が、かつてないほど重く見えた。',
      mood: 'neutral',
      nextNodeId: null,
    },
  },
}

export type DialogueState = {
  nodeId: string
}

export const initialDialogueState: DialogueState = {
  nodeId: 's01',
}

export const dialogueNodes = ep01Story

/** 初期納品後ノードIDを取得 */
export function getInitialPostDeliveryNodeId(grade: string): string {
  return 'pd01'
}

/** エピソード別・納品後会話ノードを取得 */
export function getPostDeliveryNodes(grade: string, episodeId: string = 'ep01'): Record<string, DialogueNode> {
  const postDeliveryMap: Record<string, Record<string, Record<string, DialogueNode>>> = {
    ep01: ep01PostDelivery,
    ep02: ep02PostDelivery,
    ep03: ep03PostDelivery,
  }
  const episodePostDelivery = postDeliveryMap[episodeId] || ep01PostDelivery
  return episodePostDelivery[grade] || episodePostDelivery.DAMAGED
}

/** エピソード2「染料職人の失敗」 本編会話 */
export const ep02Story: Record<string, DialogueNode> = {
  s01: {
    id: 's01',
    speaker: 'narrator',
    speakerName: '——',
    text: '翌朝、テントの前で染料の匂いが漂う中、若い女が立っていた。\n指先と袖が幾重もの色に染まっている。\n彼女は呼吸を整え、手にした布切れを差し出した。',
    mood: 'neutral',
    nextNodeId: 's02',
  },
  s02: {
    id: 's02',
    speaker: 'narrator',
    speakerName: '——',
    text: 'それは鮮やかな紅色のはずの絹布だった。\nだが、色はまだらに剥げ落ち、ところどころ白い地が見えている。\n染め直しの跡なのか、最初から失敗作なのか。',
    mood: 'analytical',
    nextNodeId: 's03',
  },
  s03: {
    id: 's03',
    speaker: 'nara',
    speakerName: 'ナーラ',
    text: '「これ、直せますか？\nベニバナで染めたんですが、媒染がうまくいかなくて……\n明礬を使ったはずなのに、色が定着しないんです。」',
    mood: 'tense',
    nextNodeId: 's04',
  },
  s04: {
    id: 's04',
    speaker: 'narrator',
    speakerName: '——',
    text: '布を広げて観察する。\n色素はカルタミン——ベニバナ特有の赤色素だ。\n水溶性で、そのままでは繊維に定着しない。',
    mood: 'analytical',
    nextNodeId: 's04b',
  },
  s04b: {
    id: 's04b',
    speaker: 'narrator',
    speakerName: '——',
    text: '明礬（アルミニウム媒染剤）でキレート錯体を作れば定着するはずだ。\nだが、布の色はまだらに抜けている。\n——媒染が、うまく働いていない。',
    mood: 'analytical',
    nextNodeId: 's05',
  },
  s05: {
    id: 's05',
    speaker: 'narrator',
    speakerName: '——',
    text: 'pHが合っていない。\n酢酸緩衝液でpH 4〜5に保ちながら媒染しないと、\nアルミニウムイオンがうまく働かず、色素が流出してしまう。',
    mood: 'analytical',
    nextNodeId: 's05b',
  },
  s05b: {
    id: 's05b',
    speaker: 'narrator',
    speakerName: '——',
    text: '温度も問題だ。\n沸騰させればカルタミンは分解してしまう。\n60〜70℃——それが限界だ。',
    mood: 'analytical',
    nextNodeId: 's06',
  },
  s06: {
    id: 's06',
    speaker: 'nara',
    speakerName: 'ナーラ',
    text: '「酸い具合に、火加減……。\nわたし、ただ適当に煮てただけでした。\nもう一度、ちゃんとやらせてください！」',
    mood: 'hopeful',
    nextNodeId: 's07',
  },
  s07: {
    id: 's07',
    speaker: 'nara',
    speakerName: 'ナーラ',
    text: '「この布、町一番の仕立屋への納品分なんです。\n初めて任された、大事な仕事で……。\n失敗したら、もう仕事をもらえなくて。」',
    mood: 'sad',
    nextNodeId: 's08',
  },
  s08: {
    id: 's08',
    speaker: '錬金術師',
    speakerName: '（錬金術師）',
    text: '——大丈夫だ。色素も布も、まだ死んでいない。\n\n液の酸い具合と火加減さえ外さなければ、媒染はやり直せる。',
    mood: 'analytical',
    nextNodeId: 's09',
  },
  s09: {
    id: 's09',
    speaker: 'nara',
    speakerName: 'ナーラ',
    text: '「本当ですか……！\nお願いします。わたし、横でしっかり見ていますから！」',
    mood: 'hopeful',
    nextNodeId: 's10',
  },
  s10: {
    id: 's10',
    speaker: 'narrator',
    speakerName: '——',
    text: '「わかりました。レシピ通りに媒染処理をしましょう。」\n\nナーラは真剣な眼差しで、こちらの手元を見守る。\n彼女にとって、この布は単なる失敗作ではないらしい。\n依頼人の期待を背負って、調合を開始する。',
    mood: 'neutral',
    nextNodeId: null,
  },
}

/** エピソード3「化合」 本編会話 */
export const ep03Story: Record<string, DialogueNode> = {
  s01: {
    id: 's01',
    speaker: 'narrator',
    speakerName: '——',
    text: '夕方。鍛冶職人らしい若い男が、少年を連れて訪ねてきた。\n少年は腕組みをして、仏頂面をしている。',
    mood: 'neutral',
    nextNodeId: 's02',
    char: 'hans',
  },
  s02: {
    id: 's02',
    speaker: 'hans',
    speakerName: 'ハンス',
    text: '「錬金術師さん、頼みがある。俺は鍛冶職人のハンス。\nこの春から、俺の打つ刃が次々と割れてな。心当たりは、仕入れ先の変わった石炭なんだが……。\n連れてきたのは、うちで炭運びをしてるレオだ」',
    mood: 'neutral',
    nextNodeId: 's02b',
  },
  s02b: {
    id: 's02b',
    speaker: 'leo',
    speakerName: 'レオ',
    text: '「……」',
    mood: 'neutral',
    nextNodeId: 's03',
    char: 'leo',
  },
  s03: {
    id: 's03',
    speaker: 'hans',
    speakerName: 'ハンス',
    text: '「刃が割れるようになったのは、炭を変えた頃からだ。\n……炭を運ぶこいつが、安い炭とすり替えて差額をくすねてるんじゃないか、って疑ってる。\nだが、確信はない。クビにする前に、本当のところを確かめたくて、無理に連れてきた」',
    mood: 'sad',
    nextNodeId: 's04',
    char: 'hans',
  },
  s04: {
    id: 's04',
    speaker: 'hans',
    speakerName: 'ハンス',
    text: '「正直、俺にも分からねえ。\n噂じゃ、学院落ちの小僧が呪いをかけたって話まで出てる。\n炭が悪いのか、こいつが何かしたのか、はっきりさせてくれ。\nこいつの疑いも、晴れるなら晴らしてやってくれ。\n割れた刃も持ってきた。見てくれ」',
    mood: 'sad',
    nextNodeId: 's05',
  },
  s05: {
    id: 's05',
    speaker: 'narrator',
    speakerName: '——',
    text: '刃の断面を見せてもらう。黒く、脆い層。\n――硫化鉄、FeS の入り方だ。\n硫黄はどこから来た？ 彼の使う燃料か、鉄そのものか。',
    mood: 'analytical',
    nextNodeId: 's06',
  },
  s06: {
    id: 's06',
    speaker: '錬金術師',
    speakerName: '（錬金術師）',
    text: '呪いじゃない。あんたの刃は、中から石みたいに変わってる。\n……その石炭、どこから買ってる？',
    mood: 'analytical',
    nextNodeId: 's07',
  },
  s07: {
    id: 's07',
    speaker: 'hans',
    speakerName: 'ハンス',
    text: '「山向こうの炭だ。安くて火持ちがいいと聞いて、この春から使い始めた」',
    mood: 'neutral',
    nextNodeId: 's08',
  },
  s08: {
    id: 's08',
    speaker: '錬金術師',
    speakerName: '（錬金術師）',
    text: 'すり替えの話じゃない。その炭、硫黄を多く含んでるんだろう。\n鉄と硫黄はな、混ぜて熱すると、脆い黒石に変わる。\nあんたの刃の中で起きているのは、それだ',
    mood: 'analytical',
    nextNodeId: 's09',
  },
  s09: {
    id: 's09',
    speaker: 'leo',
    speakerName: 'レオ',
    text: '「はっ、混ぜて熱すると石になる？\n学院じゃ、そんなもん魔術の真似事だって笑われる」',
    mood: 'angry',
    nextNodeId: 's10',
  },
  s10: {
    id: 's10',
    speaker: '錬金術師',
    speakerName: '（錬金術師）',
    text: '……口で言っても分からんだろう。ハンス、見ていてくれ',
    mood: 'neutral',
    nextNodeId: 's10b',
    char: 'hans',
  },
  s10b: {
    id: 's10b',
    speaker: 'narrator',
    speakerName: '——',
    text: '鉄粉と硫黄、二つの粉を並べた。どちらも、さらさらした粉だ。',
    mood: 'neutral',
    nextNodeId: 's11',
    char: 'hans',
  },
  s11: {
    id: 's11',
    speaker: '錬金術師',
    speakerName: '（錬金術師）',
    text: 'では、実演しよう。二つの粉を混ぜて熱する。本当に別のものになれば、粉のままではいないはずだ。\n冷めたら、あんたの金槌で叩いてみてくれ',
    mood: 'neutral',
    nextNodeId: null,
    char: 'hans',
  },
}

/** エピソード2 納品後・依頼人の反応会話 */
export const ep02PostDelivery: Record<string, Record<string, DialogueNode>> = {
  PERFECT: {
    pd01: {
      id: 'pd01',
      speaker: 'nara',
      speakerName: 'ナーラ',
      text: '布を受け取ったナーラは、しばらく言葉を失っていた。\n\n震える手で、布を光にかざす。\n鮮やかな紅が、絹全体に均一に定着している。\n\n「……すごい。本当に、すごい……！」',
      mood: 'grateful',
      nextNodeId: 'pd02',
    },
    pd02: {
      id: 'pd02',
      speaker: 'nara',
      speakerName: 'ナーラ',
      text: '「酢で酸い具合を保って、火加減もぴたりと……。これが正解だったんですね。\n師匠にも、これで胸を張って報告できます。\n本当にありがとうございました！」',
      mood: 'grateful',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ナーラは報酬を置き、大切そうに布を包んで駆けていった。\n\n「また、迷ったら来ます！\n次は藍染めで相談させてください！」\n\n彼女の背中は、朝よりずっと軽やかだった。',
      mood: 'neutral',
      nextNodeId: null,
    },
  },
  GOOD: {
    pd01: {
      id: 'pd01',
      speaker: 'nara',
      speakerName: 'ナーラ',
      text: '布を受け取り、ナーラは安堵の息を吐いた。\n\n「だいぶ良くなりました。色ムラもほとんど目立たない。\nこれなら、なんとかなりそうです。」\n\nわずかな濃淡は残るが、実用には十分な仕上がりだ。',
      mood: 'hopeful',
      nextNodeId: 'pd02',
    },
    pd02: {
      id: 'pd02',
      speaker: 'nara',
      speakerName: 'ナーラ',
      text: '「完璧じゃないですけど……これで納品できます。\n火加減、もう少しだけ丁寧にやれば完璧でしたね。\n勉強になりました。」',
      mood: 'grateful',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ナーラは報酬を払い、布を丁寧に畳んだ。\n\n「また来ます。次は失敗しないでみせますから。」\n\n前を向いた彼女の表情に、職人としての矜持が見えた。',
      mood: 'neutral',
      nextNodeId: null,
    },
  },
  PARTIAL: {
    pd01: {
      id: 'pd01',
      speaker: 'nara',
      speakerName: 'ナーラ',
      text: '布を見たナーラの眉が、わずかに下がった。\n\n「まだ、色落ちしそうな部分がありますね……。\n媒染剤の量か、温度が足りなかったのか。\nこれじゃ、洗濯したら色が抜けちゃう。」',
      mood: 'disappointed',
      nextNodeId: 'pd02',
    },
    pd02: {
      id: 'pd02',
      speaker: 'nara',
      speakerName: 'ナーラ',
      text: '「もう一回、やり直せますか？\n今度は自分で湯加減を見ながらやりますから。\n……よろしくお願いします。」',
      mood: 'tense',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ナーラは渋々報酬を払い、布を抱えて戻っていった。\n\nその足取りには、悔しさと、まだ諦めきれない思いが混ざっていた。',
      mood: 'neutral',
      nextNodeId: null,
    },
  },
  DAMAGED: {
    pd01: {
      id: 'pd01',
      speaker: 'nara',
      speakerName: 'ナーラ',
      text: '布を見た瞬間、ナーラの顔から血の気が引いた。\n\n「何これ……！ 色が完全に飛んでる！\n真っ白じゃない……茶色く変色してる……！\nこれじゃ、高かった絹が無駄になる！」',
      mood: 'angry',
      nextNodeId: 'pd02',
    },
    pd02: {
      id: 'pd02',
      speaker: 'nara',
      speakerName: 'ナーラ',
      text: '「沸騰させたんですか！？ ベニバナの赤は熱に弱いんです、煮えたぎらせたら色が死んじゃう！\n媒染以前に、色素そのものが死んでる！\nこれ、弁償してもらえますか！？」',
      mood: 'angry',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ナーラは報酬を置かず、震える手で布を抱えた。\n「……納品先に、謝りに行かなきゃ。」\n\n「二度と、頼みませんからね……！」\n\n悔しさと怒りで震える肩が、夕闇に溶けていった。',
      mood: 'neutral',
      nextNodeId: null,
    },
  },
}

/** エピソード3 納品後・反応会話（金槌テストでグレード分岐） */
export const ep03PostDelivery: Record<string, Record<string, DialogueNode>> = {
  PERFECT: {
    pd01: {
      id: 'pd01',
      speaker: 'narrator',
      speakerName: '——',
      text: '冷めた塊は、黒く、ひとかたまりになっていた。作業台の小さな金床に置くと、ハンスが腰の金槌を抜いて振り下ろした。\n――塊は、粉々に砕けた。',
      mood: 'neutral',
      nextNodeId: 'pd02',
      char: 'hans',
    },
    pd02: {
      id: 'pd02',
      speaker: 'leo',
      speakerName: 'レオ',
      text: '「砕けた……。でもよ、鉄が脆くなっただけじゃねえか」',
      mood: 'hopeful',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'hans',
      speakerName: 'ハンス',
      text: '「鉄なら、潰れるか伸びるかだ。こんな砕け方はしねえ。……石炭か。この春から使い始めた、安い石炭だ。その中に硫黄が……」',
      mood: 'grateful',
      nextNodeId: 'pd03b',
    },
    pd03b: {
      id: 'pd03b',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: '脆くなっただけなら、熱して叩けば戻るはずだ。ハンス――硫黄の入った鉄は、戻るか',
      mood: 'neutral',
      nextNodeId: 'pd03c',
    },
    pd03c: {
      id: 'pd03c',
      speaker: 'hans',
      speakerName: 'ハンス',
      text: '「……戻らねえ。何度熱して叩いても、だめだ。あれはもう、鉄じゃねえ」',
      mood: 'neutral',
      nextNodeId: 'pd03d',
    },
    pd03d: {
      id: 'pd03d',
      speaker: 'narrator',
      speakerName: '——',
      text: 'レオは黙って、砕けた破片を指でつまみ上げ、眺めていた。',
      mood: 'neutral',
      nextNodeId: 'pd04',
      char: 'leo',
    },
    pd04: {
      id: 'pd04',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: '硫黄の少ない炭に戻せば、刃は元通りになる。\nレオの疑いも、これで晴れたはずだ',
      mood: 'analytical',
      nextNodeId: 'pd05',
      char: 'hans',
    },
    pd05: {
      id: 'pd05',
      speaker: 'hans',
      speakerName: 'ハンス',
      text: '「レオ、疑って悪かった。炭のすり替えなんて、してなかったな。無理に連れてきたことも、悪かった。……これからも、うちで働いてくれ」',
      mood: 'hopeful',
      nextNodeId: 'pd06',
    },
    pd06: {
      id: 'pd06',
      speaker: 'leo',
      speakerName: 'レオ',
      text: '「……いやだ。疑って引きずってきた男の下で、働けるか」',
      mood: 'sad',
      nextNodeId: 'pd07',
    },
    pd07: {
      id: 'pd07',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ハンスは頭を下げて、テントを後にした。行き場を失くした少年は、テントの前で立ち尽くした。',
      mood: 'sad',
      nextNodeId: 'pd08',
      char: 'leo',
    },
    pd08: {
      id: 'pd08',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: '……飯と寝床くらいなら、うちにある。\n手が足りないとき、手伝え。それでいいなら',
      mood: 'hopeful',
      nextNodeId: 'pd09',
    },
    pd09: {
      id: 'pd09',
      speaker: 'leo',
      speakerName: 'レオ',
      text: '「……おれは魔術師になる男だ。一時の辛抱だからな」',
      mood: 'tense',
      nextNodeId: 'pd10',
    },
    pd10: {
      id: 'pd10',
      speaker: 'leo',
      speakerName: 'レオ',
      text: '「なあ。……なんで、粉が石になったんだ。あれ、魔術じゃないのか」',
      mood: 'hopeful',
      nextNodeId: 'pd11',
    },
    pd11: {
      id: 'pd11',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: '魔術じゃない。ものの性質だ。知りたければ、ここで見ていけ',
      mood: 'hopeful',
      nextNodeId: null,
    },
  },
  GOOD: {
    pd01: {
      id: 'pd01',
      speaker: 'narrator',
      speakerName: '——',
      text: '冷めた塊を作業台の小さな金床に置き、ハンスが腰の金槌で叩くと、表面は崩れたが、芯は潰れて伸びた。まだ鉄が残っている。',
      mood: 'neutral',
      nextNodeId: 'pd02',
      char: 'hans',
    },
    pd02: {
      id: 'pd02',
      speaker: 'leo',
      speakerName: 'レオ',
      text: '「芯は伸びた。でも、表面は石みたいに砕けた。これ……」',
      mood: 'hopeful',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'hans',
      speakerName: 'ハンス',
      text: '「十分だ。刃の中でも、こうやって変わっていくんだな。\n炭を変える。それで済む話だったんだ」',
      mood: 'grateful',
      nextNodeId: 'pd04',
    },
    pd04: {
      id: 'pd04',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: 'ああ。原因が分かれば、対処は難しくない',
      mood: 'neutral',
      nextNodeId: 'pd05',
    },
    pd05: {
      id: 'pd05',
      speaker: 'hans',
      speakerName: 'ハンス',
      text: '「レオ、疑って悪かった。炭のすり替えなんて、してなかったな。無理に連れてきたことも、悪かった。……これからも、うちで働いてくれ」',
      mood: 'hopeful',
      nextNodeId: 'pd06',
    },
    pd06: {
      id: 'pd06',
      speaker: 'leo',
      speakerName: 'レオ',
      text: '「……いやだ。疑って引きずってきた男の下で、働けるか」',
      mood: 'sad',
      nextNodeId: 'pd06b',
    },
    pd06b: {
      id: 'pd06b',
      speaker: 'narrator',
      speakerName: '——',
      text: 'ハンスは頭を下げて、テントを後にした。',
      mood: 'neutral',
      nextNodeId: 'pd07',
      char: 'leo',
    },
    pd07: {
      id: 'pd07',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: '……飯と寝床くらいなら、うちにある。\n手が足りないとき、手伝え。それでいいなら',
      mood: 'hopeful',
      nextNodeId: 'pd08',
    },
    pd08: {
      id: 'pd08',
      speaker: 'leo',
      speakerName: 'レオ',
      text: '「……一時の辛抱だからな。\n……なあ、さっきの、なんで石になったんだ」',
      mood: 'hopeful',
      nextNodeId: 'pd09',
    },
    pd09: {
      id: 'pd09',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: 'ものの性質だ。知りたければ、ここで見ていけ',
      mood: 'hopeful',
      nextNodeId: null,
    },
  },
  PARTIAL: {
    pd01: {
      id: 'pd01',
      speaker: 'narrator',
      speakerName: '——',
      text: '冷めた塊を作業台の小さな金床に置き、ハンスが腰の金槌で叩くと、塊は潰れて伸びた。端が少し崩れただけで、ほとんど鉄のままだ。',
      mood: 'disappointed',
      nextNodeId: 'pd02',
      char: 'hans',
    },
    pd02: {
      id: 'pd02',
      speaker: 'leo',
      speakerName: 'レオ',
      text: '「半分は鉄のままだ。これじゃ証明にならねえ……」',
      mood: 'disappointed',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'hans',
      speakerName: 'ハンス',
      text: '「いや、色の変わったところは確かに俺の刃の断面と同じだ。\n信じるよ。炭は変える。……レオ、疑って、引きずってきて悪かった。すり替えなんて、してなかったな。これからも、うちで働いてくれ」',
      mood: 'hopeful',
      nextNodeId: 'pd04',
    },
    pd04: {
      id: 'pd04',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: 'すまない、実演は中途半端だった。\nだが、起きていること自体は間違いない',
      mood: 'disappointed',
      nextNodeId: 'pd05',
    },
    pd05: {
      id: 'pd05',
      speaker: 'narrator',
      speakerName: '——',
      text: '働き続ける誘いを、レオは黙って断った。\n行き場のない少年に、私は寝床の隅を指さした。',
      mood: 'neutral',
      nextNodeId: null,
      char: 'leo',
    },
  },
  DAMAGED: {
    pd01: {
      id: 'pd01',
      speaker: 'narrator',
      speakerName: '——',
      text: '悪臭がテントに充満した。\n硫黄と酸が反応して、腐った卵のようなガスが出たのだ。',
      mood: 'tense',
      nextNodeId: 'pd02',
    },
    pd02: {
      id: 'pd02',
      speaker: 'leo',
      speakerName: 'レオ',
      text: '「げほっ……！ な、なんだこの臭い……！\nおれのせいじゃねえぞ、これ……！」',
      mood: 'tense',
      nextNodeId: 'pd03',
    },
    pd03: {
      id: 'pd03',
      speaker: 'hans',
      speakerName: 'ハンス',
      text: '「すまない、錬金術師さん。今日のところは出直す。\nレオ、引きずってきて悪かった。だが、疑いはまだ晴れちゃいない。……すまねえが、もう雇えねえ」',
      mood: 'disappointed',
      nextNodeId: 'pd04',
    },
    pd04: {
      id: 'pd04',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: '……私の失敗だ。材料を取り違えた。\n証明できなかった分は、私が引き取る',
      mood: 'disappointed',
      nextNodeId: 'pd05',
    },
    pd05: {
      id: 'pd05',
      speaker: 'narrator',
      speakerName: '——',
      text: '戻る場所のないレオが、テントの前で立ち尽くしていた。',
      mood: 'neutral',
      nextNodeId: 'pd06',
      char: 'leo',
    },
    pd06: {
      id: 'pd06',
      speaker: '錬金術師',
      speakerName: '（錬金術師）',
      text: '行く当てがないなら、ここにいろ。飯と寝床くらいはある。手が足りないとき、手伝え',
      mood: 'neutral',
      nextNodeId: null,
    },
  },
}
