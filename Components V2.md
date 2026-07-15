아래 ASCII는 Discord 클라이언트에서 보이는 형태를 단순화한 것입니다. 실제 화면에서는 테마, 모바일/PC, Discord UI 버전에 따라 크기와 간격이 달라집니다.

# 1. `TextDisplayBuilder`

```js
const text = new TextDisplayBuilder()
  .setContent(
    '# 서버 안내\n' +
    'Components V2로 만든 메시지입니다.\n\n' +
    '- 규칙을 확인해 주세요.\n' +
    '- 문의는 관리자에게 해주세요.'
  );

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  components: [text],
});
```

```text
┌──────────────────────────────────────────────────────┐
│ 서버 안내                                             │
│ Components V2로 만든 메시지입니다.                    │
│                                                      │
│ • 규칙을 확인해 주세요.                               │
│ • 문의는 관리자에게 해주세요.                         │
└──────────────────────────────────────────────────────┘
```

`TextDisplayBuilder` 자체에는 별도의 테두리가 없습니다. 위 테두리는 메시지 영역을 설명하기 위한 표시입니다.

---

# 2. `ButtonBuilder` + `ActionRowBuilder`

```js
const row = new ActionRowBuilder()
  .addComponents(
    new ButtonBuilder()
      .setCustomId('confirm')
      .setLabel('확인')
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId('cancel')
      .setLabel('취소')
      .setStyle(ButtonStyle.Danger),
  );

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  components: [
    new TextDisplayBuilder().setContent('작업을 진행하시겠습니까?'),
    row,
  ],
});
```

```text
┌──────────────────────────────────────────────────────┐
│ 작업을 진행하시겠습니까?                              │
│                                                      │
│ [ ✓ 확인 ]    [ × 취소 ]                             │
└──────────────────────────────────────────────────────┘
```

버튼 스타일 대응:

```text
ButtonStyle.Primary    [ 파란색 버튼 ]
ButtonStyle.Secondary  [ 회색 버튼 ]
ButtonStyle.Success    [ 초록색 버튼 ]
ButtonStyle.Danger     [ 빨간색 버튼 ]
ButtonStyle.Link       [ 링크 버튼 ↗ ]
ButtonStyle.Premium    [ 프리미엄 버튼 ]
```

---

# 3. 버튼 전체 문법

```js
const button = new ButtonBuilder()
  .setCustomId('button_id')
  .setLabel('버튼 이름')
  .setEmoji('✅')
  .setStyle(ButtonStyle.Primary)
  .setDisabled(false);
```

```text
[ ✅ 버튼 이름 ]
```

비활성화:

```js
const button = new ButtonBuilder()
  .setCustomId('disabled_button')
  .setLabel('사용 불가')
  .setStyle(ButtonStyle.Secondary)
  .setDisabled(true);
```

```text
[ 사용 불가 ]  ← 흐리게 표시되고 클릭할 수 없음
```

링크 버튼:

```js
const button = new ButtonBuilder()
  .setLabel('공식 사이트')
  .setURL('https://example.com')
  .setStyle(ButtonStyle.Link);
```

```text
[ 공식 사이트 ↗ ]
```

링크 버튼은 `customId`를 사용하지 않습니다.

```text
일반 버튼: customId 사용 / URL 사용 불가
링크 버튼: URL 사용 / customId 사용 불가
```

---

# 4. 버튼 5개를 한 행에 배치

```js
const row = new ActionRowBuilder()
  .addComponents(
    new ButtonBuilder()
      .setCustomId('one')
      .setLabel('1')
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId('two')
      .setLabel('2')
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId('three')
      .setLabel('3')
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId('four')
      .setLabel('4')
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId('five')
      .setLabel('5')
      .setStyle(ButtonStyle.Primary),
  );
```

```text
┌──────────────────────────────────────────────────────┐
│ [ 1 ]  [ 2 ]  [ 3 ]  [ 4 ]  [ 5 ]                  │
└──────────────────────────────────────────────────────┘
```

하나의 `ActionRow`에는 버튼을 최대 5개까지 배치할 수 있습니다.

---

# 5. `StringSelectMenuBuilder`

```js
const selectMenu = new StringSelectMenuBuilder()
  .setCustomId('fruit_select')
  .setPlaceholder('과일을 선택하세요')
  .setMinValues(1)
  .setMaxValues(1)
  .addOptions(
    new StringSelectMenuOptionBuilder()
      .setLabel('사과')
      .setDescription('빨간 사과를 선택합니다.')
      .setValue('apple')
      .setEmoji('🍎'),

    new StringSelectMenuOptionBuilder()
      .setLabel('바나나')
      .setDescription('노란 바나나를 선택합니다.')
      .setValue('banana')
      .setEmoji('🍌'),

    new StringSelectMenuOptionBuilder()
      .setLabel('포도')
      .setDescription('보라색 포도를 선택합니다.')
      .setValue('grape')
      .setEmoji('🍇'),
  );

const row = new ActionRowBuilder().addComponents(selectMenu);
```

접힌 상태:

```text
┌──────────────────────────────────────────────────────┐
│ [ 과일을 선택하세요                              ▼ ] │
└──────────────────────────────────────────────────────┘
```

펼친 상태:

```text
┌──────────────────────────────────────────────────────┐
│ 과일을 선택하세요                                     │
├──────────────────────────────────────────────────────┤
│ 🍎 사과                                               │
│    빨간 사과를 선택합니다.                            │
├──────────────────────────────────────────────────────┤
│ 🍌 바나나                                             │
│    노란 바나나를 선택합니다.                          │
├──────────────────────────────────────────────────────┤
│ 🍇 포도                                               │
│    보라색 포도를 선택합니다.                          │
└──────────────────────────────────────────────────────┘
```

기본 선택 옵션:

```js
new StringSelectMenuOptionBuilder()
  .setLabel('사과')
  .setValue('apple')
  .setDefault(true);
```

```text
┌──────────────────────────────────────────────────────┐
│ ✓ 🍎 사과                                             │
│   🍌 바나나                                           │
│   🍇 포도                                             │
└──────────────────────────────────────────────────────┘
```

---

# 6. 다중 선택 메뉴

```js
const selectMenu = new StringSelectMenuBuilder()
  .setCustomId('language_select')
  .setPlaceholder('언어를 선택하세요')
  .setMinValues(1)
  .setMaxValues(3)
  .addOptions(
    { label: 'JavaScript', value: 'javascript' },
    { label: 'TypeScript', value: 'typescript' },
    { label: 'Python', value: 'python' },
  );
```

```text
┌──────────────────────────────────────────────────────┐
│ 프로그래밍 언어를 1개에서 3개까지 선택                │
├──────────────────────────────────────────────────────┤
│ ✓ JavaScript                                         │
│ ✓ TypeScript                                         │
│   Python                                             │
└──────────────────────────────────────────────────────┘
```

---

# 7. `UserSelectMenuBuilder`

```js
const userSelect = new UserSelectMenuBuilder()
  .setCustomId('user_select')
  .setPlaceholder('사용자를 선택하세요')
  .setMinValues(1)
  .setMaxValues(2);

const row = new ActionRowBuilder().addComponents(userSelect);
```

```text
┌──────────────────────────────────────────────────────┐
│ [ 사용자를 선택하세요                            ▼ ] │
└──────────────────────────────────────────────────────┘
```

펼친 상태:

```text
┌──────────────────────────────────────────────────────┐
│ 🔍 사용자 검색                                        │
├──────────────────────────────────────────────────────┤
│ ◉ 홍길동          @hong                              │
│ ◉ 김철수          @chulsoo                           │
│ ◉ 관리자          @admin                             │
└──────────────────────────────────────────────────────┘
```

---

# 8. `RoleSelectMenuBuilder`

```js
const roleSelect = new RoleSelectMenuBuilder()
  .setCustomId('role_select')
  .setPlaceholder('역할을 선택하세요')
  .setMinValues(1)
  .setMaxValues(3);

const row = new ActionRowBuilder().addComponents(roleSelect);
```

```text
┌──────────────────────────────────────────────────────┐
│ [ 역할을 선택하세요                              ▼ ] │
└──────────────────────────────────────────────────────┘
```

```text
┌──────────────────────────────────────────────────────┐
│ 역할을 선택하세요                                     │
├──────────────────────────────────────────────────────┤
│ ● 관리자                                              │
│ ● 운영자                                              │
│ ● 멤버                                                │
│ ● 알림 역할                                           │
└──────────────────────────────────────────────────────┘
```

---

# 9. `ChannelSelectMenuBuilder`

```js
const channelSelect = new ChannelSelectMenuBuilder()
  .setCustomId('channel_select')
  .setPlaceholder('채널을 선택하세요')
  .setMinValues(1)
  .setMaxValues(1)
  .setChannelTypes(
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
  );

const row = new ActionRowBuilder().addComponents(channelSelect);
```

```text
┌──────────────────────────────────────────────────────┐
│ [ 채널을 선택하세요                              ▼ ] │
└──────────────────────────────────────────────────────┘
```

```text
┌──────────────────────────────────────────────────────┐
│ # 일반                                               │
│ # 공지사항                                           │
│ # 문의                                               │
└──────────────────────────────────────────────────────┘
```

`setChannelTypes()`를 사용하면 표시할 채널 종류를 제한할 수 있습니다.

---

# 10. `MentionableSelectMenuBuilder`

사용자와 역할을 모두 선택할 수 있습니다.

```js
const mentionableSelect = new MentionableSelectMenuBuilder()
  .setCustomId('mentionable_select')
  .setPlaceholder('사용자 또는 역할을 선택하세요')
  .setMinValues(1)
  .setMaxValues(3);

const row = new ActionRowBuilder()
  .addComponents(mentionableSelect);
```

```text
┌──────────────────────────────────────────────────────┐
│ [ 사용자 또는 역할을 선택하세요                  ▼ ] │
└──────────────────────────────────────────────────────┘
```

```text
┌──────────────────────────────────────────────────────┐
│ 사용자                                               │
│ ◉ 홍길동                                             │
│ ◉ 김철수                                             │
│                                                      │
│ 역할                                                 │
│ ● 관리자                                             │
│ ● 멤버                                               │
└──────────────────────────────────────────────────────┘
```

---

# 11. `SeparatorBuilder`

```js
const separator = new SeparatorBuilder()
  .setDivider(true)
  .setSpacing(SeparatorSpacingSize.Large);

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  components: [
    new TextDisplayBuilder().setContent('# 상단 영역'),
    separator,
    new TextDisplayBuilder().setContent('하단 영역'),
  ],
});
```

```text
┌──────────────────────────────────────────────────────┐
│ 상단 영역                                             │
│                                                      │
│ ──────────────────────────────────────────────────── │
│                                                      │
│ 하단 영역                                             │
└──────────────────────────────────────────────────────┘
```

구분선 없이 여백만 추가:

```js
const separator = new SeparatorBuilder()
  .setDivider(false)
  .setSpacing(SeparatorSpacingSize.Large);
```

```text
┌──────────────────────────────────────────────────────┐
│ 상단 영역                                             │
│                                                      │
│                                                      │
│ 하단 영역                                             │
└──────────────────────────────────────────────────────┘
```

작은 간격:

```js
.setSpacing(SeparatorSpacingSize.Small)
```

큰 간격:

```js
.setSpacing(SeparatorSpacingSize.Large)
```

---

# 12. `SectionBuilder` + 버튼 액세서리

`SectionBuilder`는 왼쪽에 텍스트, 오른쪽에 버튼 또는 썸네일을 배치합니다.

```js
const section = new SectionBuilder()
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '## 서버 인증\n' +
        '아래 버튼을 눌러 서버 인증을 완료하세요.'
      ),
  )
  .setButtonAccessory(
    new ButtonBuilder()
      .setCustomId('verify')
      .setLabel('인증')
      .setStyle(ButtonStyle.Success),
  );

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  components: [section],
});
```

```text
┌──────────────────────────────────────────────────────┐
│ 서버 인증                                [ 인증 ]     │
│ 아래 버튼을 눌러 서버 인증을 완료하세요.             │
└──────────────────────────────────────────────────────┘
```

텍스트가 여러 개인 경우:

```js
const section = new SectionBuilder()
  .addTextDisplayComponents(
    new TextDisplayBuilder().setContent('## 상품 정보'),
    new TextDisplayBuilder().setContent('가격: 10,000원'),
    new TextDisplayBuilder().setContent('재고: 5개'),
  )
  .setButtonAccessory(
    new ButtonBuilder()
      .setCustomId('buy')
      .setLabel('구매')
      .setStyle(ButtonStyle.Primary),
  );
```

```text
┌──────────────────────────────────────────────────────┐
│ 상품 정보                                [ 구매 ]     │
│ 가격: 10,000원                                        │
│ 재고: 5개                                            │
└──────────────────────────────────────────────────────┘
```

---

# 13. `SectionBuilder` + `ThumbnailBuilder`

```js
const thumbnail = new ThumbnailBuilder()
  .setURL('https://example.com/product.png')
  .setDescription('상품 이미지');

const section = new SectionBuilder()
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '## 프리미엄 이용권\n' +
        '**가격:** 9,900원\n' +
        '**기간:** 30일'
      ),
  )
  .setThumbnailAccessory(thumbnail);
```

```text
┌──────────────────────────────────────────────────────┐
│ 프리미엄 이용권                          ┌──────────┐ │
│ 가격: 9,900원                            │          │ │
│ 기간: 30일                               │  상품    │ │
│                                          │  이미지  │ │
│                                          │          │ │
│                                          └──────────┘ │
└──────────────────────────────────────────────────────┘
```

스포일러 이미지:

```js
const thumbnail = new ThumbnailBuilder()
  .setURL('https://example.com/image.png')
  .setSpoiler(true);
```

```text
┌──────────────────────────────────────────────────────┐
│ 설명 텍스트                              ┌──────────┐ │
│                                          │ SPOILER  │ │
│                                          │ 클릭하여 │ │
│                                          │ 보기     │ │
│                                          └──────────┘ │
└──────────────────────────────────────────────────────┘
```

---

# 14. `ContainerBuilder`

`ContainerBuilder`는 여러 컴포넌트를 하나의 박스 안에 묶습니다.

```js
const container = new ContainerBuilder()
  .setAccentColor(0x5865F2)
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent('# 서버 정보'),
  )
  .addSeparatorComponents(
    new SeparatorBuilder()
      .setDivider(true)
      .setSpacing(SeparatorSpacingSize.Small),
  )
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '**서버 이름:** Example Server\n' +
        '**멤버 수:** 1,250명\n' +
        '**상태:** 정상'
      ),
  );

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  components: [container],
});
```

```text
  파란색 강조선
  ↓
╔══════════════════════════════════════════════════════╗
║ 서버 정보                                             ║
║ ──────────────────────────────────────────────────── ║
║ 서버 이름: Example Server                            ║
║ 멤버 수: 1,250명                                     ║
║ 상태: 정상                                           ║
╚══════════════════════════════════════════════════════╝
```

실제 Discord에서는 전체 테두리보다 왼쪽 강조색과 카드형 배경으로 표현될 수 있습니다.

---

# 15. `ContainerBuilder` 안에 버튼 넣기

```js
const container = new ContainerBuilder()
  .setAccentColor(0x57F287)
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '## 가입 신청\n' +
        '아래 버튼을 눌러 가입을 신청하세요.'
      ),
  )
  .addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('join')
        .setLabel('가입 신청')
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId('info')
        .setLabel('자세히')
        .setStyle(ButtonStyle.Secondary),
    ),
  );
```

```text
╔══════════════════════════════════════════════════════╗
║ 가입 신청                                             ║
║ 아래 버튼을 눌러 가입을 신청하세요.                   ║
║                                                      ║
║ [ 가입 신청 ]  [ 자세히 ]                            ║
╚══════════════════════════════════════════════════════╝
```

---

# 16. `ContainerBuilder` 안에 선택 메뉴 넣기

```js
const container = new ContainerBuilder()
  .setAccentColor(0xFEE75C)
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent('## 알림 설정\n받고 싶은 알림을 선택하세요.'),
  )
  .addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('notification_select')
        .setPlaceholder('알림 종류 선택')
        .addOptions(
          {
            label: '공지 알림',
            value: 'announcement',
          },
          {
            label: '이벤트 알림',
            value: 'event',
          },
          {
            label: '업데이트 알림',
            value: 'update',
          },
        ),
    ),
  );
```

```text
╔══════════════════════════════════════════════════════╗
║ 알림 설정                                             ║
║ 받고 싶은 알림을 선택하세요.                         ║
║                                                      ║
║ [ 알림 종류 선택                                 ▼ ] ║
╚══════════════════════════════════════════════════════╝
```

---

# 17. `MediaGalleryBuilder`

여러 이미지를 갤러리 형태로 표시합니다.

```js
const gallery = new MediaGalleryBuilder()
  .addItems(
    new MediaGalleryItemBuilder()
      .setURL('https://example.com/image1.png')
      .setDescription('첫 번째 이미지'),

    new MediaGalleryItemBuilder()
      .setURL('https://example.com/image2.png')
      .setDescription('두 번째 이미지'),

    new MediaGalleryItemBuilder()
      .setURL('https://example.com/image3.png')
      .setDescription('세 번째 이미지'),
  );

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  components: [
    new TextDisplayBuilder().setContent('# 이미지 갤러리'),
    gallery,
  ],
});
```

```text
┌──────────────────────────────────────────────────────┐
│ 이미지 갤러리                                        │
│                                                      │
│ ┌──────────────────┐  ┌──────────────────┐           │
│ │                  │  │                  │           │
│ │    이미지 1      │  │    이미지 2      │           │
│ │                  │  │                  │           │
│ └──────────────────┘  └──────────────────┘           │
│                                                      │
│ ┌────────────────────────────────────────┐           │
│ │                                        │           │
│ │               이미지 3                 │           │
│ │                                        │           │
│ └────────────────────────────────────────┘           │
└──────────────────────────────────────────────────────┘
```

이미지 수와 비율에 따라 Discord가 자동으로 배열합니다.

---

# 18. 갤러리 이미지 스포일러

```js
const item = new MediaGalleryItemBuilder()
  .setURL('https://example.com/spoiler.png')
  .setDescription('스포일러 이미지')
  .setSpoiler(true);
```

```text
┌──────────────────────────────────────────────────────┐
│                                                      │
│                    SPOILER                           │
│              클릭하여 이미지 보기                    │
│                                                      │
└──────────────────────────────────────────────────────┘
```

---

# 19. 첨부 파일 이미지 사용

로컬 파일을 첨부하고 컴포넌트에서 참조할 수 있습니다.

```js
const thumbnail = new ThumbnailBuilder()
  .setURL('attachment://profile.png')
  .setDescription('프로필 이미지');

const section = new SectionBuilder()
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent('## 사용자 프로필\n이름: 홍길동'),
  )
  .setThumbnailAccessory(thumbnail);

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  files: [
    {
      attachment: './images/profile.png',
      name: 'profile.png',
    },
  ],
  components: [section],
});
```

```text
┌──────────────────────────────────────────────────────┐
│ 사용자 프로필                            ┌──────────┐ │
│ 이름: 홍길동                             │ 프로필   │ │
│                                          │ 이미지   │ │
│                                          └──────────┘ │
└──────────────────────────────────────────────────────┘
```

중요한 대응 관계:

```text
첨부 파일 이름
name: 'profile.png'

컴포넌트 참조
attachment://profile.png
```

두 이름이 정확히 같아야 합니다.

---

# 20. `FileBuilder`

다운로드 가능한 첨부 파일을 메시지 안에 표시합니다.

```js
const fileComponent = new FileBuilder()
  .setURL('attachment://manual.pdf');

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  files: [
    {
      attachment: './files/manual.pdf',
      name: 'manual.pdf',
    },
  ],
  components: [
    new TextDisplayBuilder()
      .setContent('# 사용 설명서'),
    fileComponent,
  ],
});
```

```text
┌──────────────────────────────────────────────────────┐
│ 사용 설명서                                           │
│                                                      │
│ ┌──────────────────────────────────────────────────┐ │
│ │ 📄 manual.pdf                                    │ │
│ │ PDF 문서                              [ 다운로드 ] │ │
│ └──────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────┘
```

스포일러 파일:

```js
const fileComponent = new FileBuilder()
  .setURL('attachment://secret.pdf')
  .setSpoiler(true);
```

```text
┌──────────────────────────────────────────────────────┐
│ █████████████████  스포일러 첨부 파일                 │
│ 클릭하여 표시                                         │
└──────────────────────────────────────────────────────┘
```

---

# 21. 완성형 서버 안내 메시지

```js
const headerSection = new SectionBuilder()
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '# Example Community\n' +
        '개발자와 디자이너를 위한 커뮤니티입니다.'
      ),
  )
  .setThumbnailAccessory(
    new ThumbnailBuilder()
      .setURL('https://example.com/server-icon.png')
      .setDescription('서버 아이콘'),
  );

const ruleText = new TextDisplayBuilder()
  .setContent(
    '## 기본 규칙\n' +
    '1. 상대방을 존중하세요.\n' +
    '2. 광고와 도배를 금지합니다.\n' +
    '3. 채널 목적에 맞는 내용을 작성하세요.'
  );

const buttonRow = new ActionRowBuilder()
  .addComponents(
    new ButtonBuilder()
      .setCustomId('agree_rules')
      .setLabel('규칙에 동의')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setLabel('공식 홈페이지')
      .setURL('https://example.com')
      .setStyle(ButtonStyle.Link),
  );

const container = new ContainerBuilder()
  .setAccentColor(0x5865F2)
  .addSectionComponents(headerSection)
  .addSeparatorComponents(
    new SeparatorBuilder()
      .setDivider(true)
      .setSpacing(SeparatorSpacingSize.Large),
  )
  .addTextDisplayComponents(ruleText)
  .addSeparatorComponents(
    new SeparatorBuilder()
      .setDivider(false)
      .setSpacing(SeparatorSpacingSize.Small),
  )
  .addActionRowComponents(buttonRow);

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  components: [container],
});
```

예상 화면:

```text
╔══════════════════════════════════════════════════════╗
║ Example Community                        ┌──────────┐ ║
║ 개발자와 디자이너를 위한 커뮤니티입니다. │  서버    │ ║
║                                          │  아이콘  │ ║
║                                          └──────────┘ ║
║ ──────────────────────────────────────────────────── ║
║                                                      ║
║ 기본 규칙                                             ║
║ 1. 상대방을 존중하세요.                               ║
║ 2. 광고와 도배를 금지합니다.                          ║
║ 3. 채널 목적에 맞는 내용을 작성하세요.                ║
║                                                      ║
║ [ ✅ 규칙에 동의 ]  [ 공식 홈페이지 ↗ ]              ║
╚══════════════════════════════════════════════════════╝
```

---

# 22. 상품 카드 예제

```js
const productSection = new SectionBuilder()
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '## 프리미엄 플랜\n' +
        '**가격:** 월 9,900원\n' +
        '**혜택:** 광고 제거, 전용 기능, 우선 지원'
      ),
  )
  .setThumbnailAccessory(
    new ThumbnailBuilder()
      .setURL('https://example.com/product.png')
      .setDescription('프리미엄 플랜'),
  );

const actionRow = new ActionRowBuilder()
  .addComponents(
    new ButtonBuilder()
      .setCustomId('purchase_premium')
      .setLabel('구매하기')
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId('premium_details')
      .setLabel('자세히 보기')
      .setStyle(ButtonStyle.Secondary),
  );

const container = new ContainerBuilder()
  .setAccentColor(0xF1C40F)
  .addSectionComponents(productSection)
  .addSeparatorComponents(
    new SeparatorBuilder()
      .setDivider(true)
      .setSpacing(SeparatorSpacingSize.Small),
  )
  .addActionRowComponents(actionRow);
```

```text
╔══════════════════════════════════════════════════════╗
║ 프리미엄 플랜                            ┌──────────┐ ║
║ 가격: 월 9,900원                         │ 상품     │ ║
║ 혜택: 광고 제거, 전용 기능, 우선 지원    │ 이미지   │ ║
║                                          └──────────┘ ║
║ ──────────────────────────────────────────────────── ║
║ [ 구매하기 ]  [ 자세히 보기 ]                       ║
╚══════════════════════════════════════════════════════╝
```

---

# 23. 상태 대시보드 예제

```js
const container = new ContainerBuilder()
  .setAccentColor(0x57F287)
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '# 서비스 상태\n' +
        '마지막 확인: <t:1750000000:R>'
      ),
  )
  .addSeparatorComponents(
    new SeparatorBuilder()
      .setDivider(true)
      .setSpacing(SeparatorSpacingSize.Small),
  )
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '🟢 **API 서버** — 정상\n' +
        '🟢 **데이터베이스** — 정상\n' +
        '🟡 **이미지 서버** — 응답 지연\n' +
        '🔴 **결제 서버** — 점검 중'
      ),
  );
```

```text
╔══════════════════════════════════════════════════════╗
║ 서비스 상태                                           ║
║ 마지막 확인: 3분 전                                   ║
║ ──────────────────────────────────────────────────── ║
║ 🟢 API 서버       정상                                ║
║ 🟢 데이터베이스   정상                                ║
║ 🟡 이미지 서버    응답 지연                           ║
║ 🔴 결제 서버      점검 중                             ║
╚══════════════════════════════════════════════════════╝
```

---

# 24. 페이지네이션 예제

```js
const navigationRow = new ActionRowBuilder()
  .addComponents(
    new ButtonBuilder()
      .setCustomId('first_page')
      .setLabel('처음')
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId('previous_page')
      .setLabel('이전')
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId('page_indicator')
      .setLabel('2 / 10')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),

    new ButtonBuilder()
      .setCustomId('next_page')
      .setLabel('다음')
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId('last_page')
      .setLabel('마지막')
      .setStyle(ButtonStyle.Secondary),
  );

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  components: [
    new TextDisplayBuilder()
      .setContent(
        '# 사용자 목록\n' +
        '11. 홍길동\n' +
        '12. 김철수\n' +
        '13. 이영희'
      ),
    navigationRow,
  ],
});
```

```text
┌──────────────────────────────────────────────────────┐
│ 사용자 목록                                           │
│ 11. 홍길동                                            │
│ 12. 김철수                                            │
│ 13. 이영희                                            │
│                                                      │
│ [ 처음 ] [ 이전 ] [ 2 / 10 ] [ 다음 ] [ 마지막 ]    │
└──────────────────────────────────────────────────────┘
```

---

# 25. 버튼 클릭 후 메시지 변경

초기 화면:

```text
╔══════════════════════════════════════════════════════╗
║ 서버 인증                                             ║
║ 인증 버튼을 눌러주세요.                               ║
║                                                      ║
║ [ 인증하기 ]                                         ║
╚══════════════════════════════════════════════════════╝
```

처리 코드:

```js
client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isButton()) return;

  if (interaction.customId === 'verify') {
    const completedContainer = new ContainerBuilder()
      .setAccentColor(0x57F287)
      .addTextDisplayComponents(
        new TextDisplayBuilder()
          .setContent(
            '# 인증 완료\n' +
            `${interaction.user}님의 인증이 완료되었습니다.`
          ),
      );

    await interaction.update({
      components: [completedContainer],
    });
  }
});
```

클릭 후:

```text
╔══════════════════════════════════════════════════════╗
║ 인증 완료                                             ║
║ @홍길동님의 인증이 완료되었습니다.                     ║
╚══════════════════════════════════════════════════════╝
```

---

# 26. 선택 메뉴 처리 후 화면 변경

```js
client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isStringSelectMenu()) return;

  if (interaction.customId === 'fruit_select') {
    const selected = interaction.values.join(', ');

    await interaction.update({
      components: [
        new TextDisplayBuilder()
          .setContent(`선택한 값: **${selected}**`),
      ],
    });
  }
});
```

선택 전:

```text
┌──────────────────────────────────────────────────────┐
│ [ 과일을 선택하세요                              ▼ ] │
└──────────────────────────────────────────────────────┘
```

사과 선택 후:

```text
┌──────────────────────────────────────────────────────┐
│ 선택한 값: apple                                     │
└──────────────────────────────────────────────────────┘
```

---

# 27. Ephemeral Components V2

```js
await interaction.reply({
  flags:
    MessageFlags.IsComponentsV2 |
    MessageFlags.Ephemeral,

  components: [
    new TextDisplayBuilder()
      .setContent('이 메시지는 명령어를 실행한 사용자만 볼 수 있습니다.'),
  ],
});
```

```text
┌──────────────────────────────────────────────────────┐
│ 이 메시지는 명령어를 실행한 사용자만 볼 수 있습니다. │
│                                                      │
│                                  나에게만 표시됨      │
└──────────────────────────────────────────────────────┘
```

두 플래그를 함께 사용합니다.

```text
IsComponentsV2 | Ephemeral
```

---

# 28. 전체 레이아웃 관계

```text
Message
│
├─ TextDisplay
│
├─ Separator
│
├─ Section
│  ├─ TextDisplay
│  └─ Accessory
│     ├─ Button
│     └─ Thumbnail
│
├─ MediaGallery
│  ├─ MediaGalleryItem
│  ├─ MediaGalleryItem
│  └─ MediaGalleryItem
│
├─ File
│
├─ ActionRow
│  ├─ Button × 최대 5
│  └─ 또는 SelectMenu × 1
│
└─ Container
   ├─ TextDisplay
   ├─ Section
   ├─ Separator
   ├─ MediaGallery
   ├─ File
   └─ ActionRow
```

`ActionRow`의 잘못된 구성:

```text
ActionRow
├─ Button
└─ SelectMenu
```

버튼과 선택 메뉴를 같은 행에 혼합하면 안 됩니다.

올바른 구성:

```text
ActionRow 1
├─ Button
├─ Button
└─ Button

ActionRow 2
└─ SelectMenu
```

---

# 29. 실전 종합 예제

```js
const header = new SectionBuilder()
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '# 고객 지원 센터\n' +
        '문의 유형을 선택하거나 자주 묻는 질문을 확인하세요.'
      ),
  )
  .setThumbnailAccessory(
    new ThumbnailBuilder()
      .setURL('https://example.com/support.png')
      .setDescription('고객 지원 아이콘'),
  );

const categoryMenu = new StringSelectMenuBuilder()
  .setCustomId('support_category')
  .setPlaceholder('문의 유형 선택')
  .addOptions(
    {
      label: '결제 문의',
      description: '결제 및 환불 관련 문의',
      value: 'payment',
      emoji: '💳',
    },
    {
      label: '계정 문의',
      description: '로그인 및 계정 관련 문의',
      value: 'account',
      emoji: '👤',
    },
    {
      label: '기술 문의',
      description: '오류 및 기능 관련 문의',
      value: 'technical',
      emoji: '🛠️',
    },
  );

const menuRow = new ActionRowBuilder()
  .addComponents(categoryMenu);

const buttonRow = new ActionRowBuilder()
  .addComponents(
    new ButtonBuilder()
      .setCustomId('create_ticket')
      .setLabel('문의 생성')
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId('faq')
      .setLabel('자주 묻는 질문')
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setLabel('공식 문서')
      .setURL('https://example.com/docs')
      .setStyle(ButtonStyle.Link),
  );

const supportContainer = new ContainerBuilder()
  .setAccentColor(0x5865F2)
  .addSectionComponents(header)
  .addSeparatorComponents(
    new SeparatorBuilder()
      .setDivider(true)
      .setSpacing(SeparatorSpacingSize.Large),
  )
  .addTextDisplayComponents(
    new TextDisplayBuilder()
      .setContent(
        '## 운영 시간\n' +
        '평일 오전 9시부터 오후 6시까지\n\n' +
        '평균 응답 시간: 1시간'
      ),
  )
  .addActionRowComponents(menuRow)
  .addActionRowComponents(buttonRow);

await interaction.reply({
  flags: MessageFlags.IsComponentsV2,
  components: [supportContainer],
});
```

예상 화면:

```text
╔══════════════════════════════════════════════════════╗
║ 고객 지원 센터                           ┌──────────┐ ║
║ 문의 유형을 선택하거나 자주 묻는 질문을  │ 고객지원 │ ║
║ 확인하세요.                             │ 아이콘   │ ║
║                                          └──────────┘ ║
║ ──────────────────────────────────────────────────── ║
║                                                      ║
║ 운영 시간                                             ║
║ 평일 오전 9시부터 오후 6시까지                        ║
║                                                      ║
║ 평균 응답 시간: 1시간                                 ║
║                                                      ║
║ [ 문의 유형 선택                                 ▼ ] ║
║                                                      ║
║ [ 문의 생성 ] [ 자주 묻는 질문 ] [ 공식 문서 ↗ ]    ║
╚══════════════════════════════════════════════════════╝
```

# 핵심 배치 규칙 요약

```text
TextDisplay
└─ 일반 텍스트와 Markdown 출력

Section
├─ 왼쪽: TextDisplay 1개 이상
└─ 오른쪽: Button 또는 Thumbnail 1개

ActionRow
├─ Button 최대 5개
└─ 또는 SelectMenu 1개

Container
└─ 여러 컴포넌트를 카드처럼 그룹화

MediaGallery
└─ 이미지 여러 개 표시

Separator
└─ 구분선 또는 여백

File
└─ 첨부 파일 표시
```

가장 일반적인 Components V2 화면 구조는 다음 형태입니다.

```text
Container
├─ Section
│  ├─ 제목과 설명
│  └─ Thumbnail
├─ Separator
├─ TextDisplay
├─ MediaGallery
├─ ActionRow
│  └─ SelectMenu
└─ ActionRow
   ├─ Button
   ├─ Button
   └─ Button
```
