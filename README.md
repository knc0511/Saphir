# RailRa

RailRa는 Discord 서버 운영을 보조하는 봇입니다. 서버 관리자가 설정한 채널로 음성 채널 활동, 메시지 변경, 리액션 변경 등을 로그로 보내며, 사용자가 특정 음성 채널에 입장하면 임시 음성 채널을 생성하고 자동으로 이동시킬 수 있습니다.

## 주요 기능

- 음성 채널 입장·퇴장·이동 로그
- 메시지 삭제·수정 로그
- 리액션 추가·삭제 로그
- 커스텀 이모지, 첨부파일, 스티커 정보 표시
- 임시 음성 채널 자동 생성·이동·삭제
- `/로그설정`, `/임시통화방설정` 명령어를 통한 서버별 설정
- 서버별 설정을 JSON 파일에 저장

## 실행 흐름

루트 `index.js`가 환경 변수를 읽고 `src/app/bootstrap.js`의 `startRailRa()`를 실행합니다. 봇이 시작되면 Discord Client를 생성하고 이벤트 핸들러를 등록한 뒤, 로그인 완료 시 Slash Command를 등록합니다. 이후 들어오는 명령어와 버튼·선택 메뉴 상호작용은 `interactionRouter.js`가 각 핸들러로 전달합니다.

## 디렉터리 및 파일 역할

### `src/app`

- `bootstrap.js`: RailRa의 시작점입니다. Client 생성, 이벤트 등록, 상호작용 라우터 연결, 로그인, 준비 완료 후 명령어 등록을 조정합니다.
- `createClient.js`: Discord Client와 필요한 Gateway Intent·Partial을 생성하고 봇 Presence를 설정합니다.
- `registerEvents.js`: 음성, 메시지, 리액션 관련 이벤트 핸들러를 한 곳에서 등록합니다.
- `commandRegistry.js`: Slash Command 정의를 Discord에 등록합니다.
- `interactionRouter.js`: Slash Command, 버튼, 문자열 선택 메뉴를 해당 핸들러로 라우팅합니다.

### `src/commands`

- `logsettingCommand.js`: `/로그설정` Slash Command의 이름, 설명, 옵션, 권한을 정의합니다.
- `logsettingHandler.js`: 로그 종류·로그 채널·활성화 여부를 표시하고 설정하는 패널을 처리합니다.
- `voiceTempSettingCommand.js`: `/임시통화방설정` Slash Command를 정의합니다.
- `voiceTempSettingHandler.js`: 임시 음성 채널 설정 패널과 서버별 임시 채널 설정·생성 채널 목록 저장을 담당합니다.

### `src/infrastructure`

- `storage.js`: `data/logsettings.json`을 읽고 쓰며 서버별 로그 설정을 정규화하고 저장합니다.

### `src/voiceLog`

- `voiceJoinLog.js`: 사용자의 음성 채널 입장 로그를 전송합니다.
- `voiceLeaveLog.js`: 사용자의 음성 채널 퇴장 로그를 전송합니다.
- `voiceMoveLog.js`: 사용자의 음성 채널 이동 전·후 정보를 전송합니다.

### `src/voiceTemp`

- `voiceTempCreate.js`: 설정된 트리거 음성 채널 입장 시 임시 음성 채널을 생성하거나 기존 빈 채널을 재사용하고 사용자를 이동시킵니다.
- `voiceTempDelete.js`: 추적 중인 임시 음성 채널이 비면 삭제합니다.
- `voiceTempLog.js`: 임시 음성 채널 관련 로그 기능을 위한 자리이며, 현재는 실제 로직이 없습니다.

### `src/message`

- `messageDeleteLog.js`: 삭제된 메시지의 작성자, 내용, 채널, 첨부 미디어와 삭제 시각을 로그로 전송합니다.
- `messageEditLog.js`: 수정 전·후 메시지 내용과 미디어 차이를 비교해 로그로 전송합니다.
- `media/emojiUtils.js`: 메시지에서 커스텀 이모지를 추출하고 URL을 생성합니다.
- `media/fileUtils.js`: 첨부파일 정보를 추출하고 표시용 내용을 만듭니다.
- `media/stickerUtils.js`: 스티커 정보를 추출·조회하고 표시용 내용을 만듭니다.
- `media/mediaLinks.js`: 이모지, 첨부파일, 스티커를 로그에 표시할 링크 목록으로 조합합니다.

### `src/reaction`

- `reactionAddLog.js`: 리액션 추가 정보를 로그로 전송합니다.
- `reactionRemoveLog.js`: 리액션 삭제 정보를 로그로 전송합니다.

### `src/utils` 및 `src/lib`

- `utils/logGuards.js`: 봇, 웹훅, 시스템 메시지 등 자동화 이벤트를 로그에서 제외하는 검사 함수입니다.
- `lib/logging.js`: 공통 로그 구분선 등 보조 로깅 기능을 제공합니다.

## 설정 및 데이터

- `.env`: `TOKEN`에 Discord Bot Token을 설정합니다.
- `data/logsettings.json`: 서버별 로그 채널과 로그 활성화 상태를 저장합니다.
- `data/voiceTempSettings.json`: 서버별 임시 음성 채널 설정과 생성된 임시 채널 ID를 저장합니다.
- `RAILRA_ROOT_DIR` 환경 변수를 지정하면 데이터 저장 기준 경로를 변경할 수 있습니다.

## 주의사항

Discord Developer Portal에서 봇에 필요한 Gateway Intent를 활성화해야 합니다. 특히 메시지 내용과 음성 상태를 사용하는 기능은 `Message Content Intent`와 `Guild Voice States` 설정의 영향을 받습니다.
