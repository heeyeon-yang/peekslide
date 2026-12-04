# 함께 발표 서버

발표 세션의 현재 페이지와 단계를 접속자 모두에게 보내는 서버입니다.
API Gateway WebSocket, Lambda 하나, DynamoDB 테이블 하나로 구성됩니다.

- `lambda/core.mjs`: 세션 로직 (로컬 개발 서버 `dev/live-dev.mjs`도 같은 파일을 씀)
- `lambda/index.mjs`: API Gateway, DynamoDB 연결
- `template.yaml`: 배포 템플릿

## 로컬 확인

`npm run dev` 만 실행하면 `/__live` 로 같은 서버가 뜹니다. 별도 설정은 없습니다.

## 배포 (AWS CloudShell, 서울 리전)

세션 열기는 관리자만 할 수 있어서, 관리자 Lambda의 `TOKEN_SECRET` 을 같이 넘깁니다.

```bash
cd ~/peekslide && git pull
cd live
S=$(aws lambda get-function-configuration --function-name peekslide-admin-api --query 'Environment.Variables.TOKEN_SECRET' --output text)
sam deploy --stack-name peekslide-live --region ap-northeast-2 --capabilities CAPABILITY_IAM --resolve-s3 --parameter-overrides AdminTokenSecret="$S"
```

처음 배포라면 출력되는 `LiveUrl` 값을 `js/live.js` 의 `LIVE_URL` 에 넣고 사이트를 다시 배포합니다.

## 데이터

테이블 `peekslide-live` 하나에 저장합니다.

- `D#프로젝트`: 프로젝트별 고정 링크 (방 코드, 호스트 키, 발표자 키). 삭제되지 않음
- `L#방코드`: 방 코드 → 프로젝트
- `R#방코드`: 열려 있는 세션 (현재 위치, 접속자). 종료하거나 12시간이 지나면 삭제
- `C#connectionId`: 연결 정보. 12시간 뒤 삭제
