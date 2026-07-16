# TODO

## 세레니티 로그기능에 관한사항

- 음성방 입장로그 - 통화방 입장 / 퇴장 / 이동 기록용 로그
- 음성방 이름변경로그 - VoiceTemp 로 생성된 임시통화방 이름변경 기록용 로그
- 메시지 수정로그 - 메시지 수정 로그
- 메시지 삭제로그 - 메시지 삭제 로그
- 이모지 로그 - 클라이언트가 설명을 안해줌
- 반응로그 - 메시지에 추가 및 삭제된 반응 기록용 로그
- 티켓로그 - 나도 몰라 시방

시봉, 뭔가가 애매하네....

## commands가 명령어 정의·도메인 로직·저장소 역할을 모두 가짐

예를 들어 [voiceTempSettingHandler.js](C:/code/coop/RailRa/src/commands/voiceTempSettingHandler.js)는 다음을 모두 처리합니다.

- Discord interaction 처리
- 임시 채널 상태 모델
- JSON 저장
- 번호 예약
- cleanup 상태 관리
- 패널 UI 생성
이 파일은 현재 13KB 이상이라 가장 먼저 분리할 대상입니다.

## logging과 reaction의 공통 기반이 없음

현재:
logging/
  messageDeleteLog.js
  messageEditLog.js
  voiceLog.js

reaction/
  reactionLog.js

각 파일에서 반복적으로 다음 작업을 합니다.

- 설정 조회
- 로그 채널 fetch
- 채널 타입 확인
- send()
- 오류 출력

다음 공통 모듈을 두는 것이 좋습니다.
src/logging/
├─ logChannel.js
├─ messageDeleteLog.js
├─ messageEditLog.js
└─ voiceLog.js

logChannel.js에는 다음 정도만 둡니다.
getConfiguredLogChannel(client, channelId)
sendLogMessage(client, channelId, payload)

메시지 삭제·수정 자체는 계속 분리하는 것이 맞습니다.
