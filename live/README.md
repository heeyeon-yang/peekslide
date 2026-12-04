# 함께 발표 서버

발표 세션의 현재 페이지와 단계를 접속자 모두에게 보내는 서버입니다.
API Gateway WebSocket, Lambda 하나, DynamoDB 테이블 하나로 구성됩니다.

- `lambda/core.mjs`: 세션 로직 (로컬 개발 서버 `dev/live-dev.mjs`도 같은 파일을 씀)
- `lambda/index.mjs`: API Gateway, DynamoDB 연결
- `template.yaml`: 배포 템플릿

## 로컬 확인

`npm run dev` 만 실행하면 `/__live` 로 같은 서버가 뜹니다. 별도 설정은 없습니다.

## 배포 (처음 한 번)

```bash
cd live
sam deploy --guided --stack-name peekslide-live --region ap-northeast-2 --capabilities CAPABILITY_IAM
```

끝나면 출력되는 `LiveUrl` 값을 `js/live.js` 의 `LIVE_URL` 에 넣고 사이트를 다시 배포합니다.

## 코드 수정 후

```bash
cd live && sam deploy
```

## 데이터

테이블 `peekslide-live` 하나에 방(`R#방코드`)과 연결(`C#connectionId`)을 저장합니다.
`ttl` 로 12시간 뒤 자동 삭제됩니다.
