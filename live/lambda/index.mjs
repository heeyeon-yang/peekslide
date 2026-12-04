// API Gateway WebSocket ($connect, $disconnect, $default) -> core.handle
// 테이블 하나(pk=id): 방은 "R#<방>", 연결은 "C#<connectionId>". ttl 로 12시간 뒤 자동 삭제.
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from "@aws-sdk/client-apigatewaymanagementapi";
import { handle } from "./core.mjs";

const T = process.env.TABLE;
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const ttl = () => Math.floor(Date.now() / 1000) + 12 * 3600;
const strip = it => { if (!it) return null; const { id, ttl: _, ...rest } = it; return rest; };

const db = {
  getRoom: async id => { const r = await ddb.send(new GetCommand({ TableName: T, Key: { id: "R#" + id } })); return r.Item ? { ...strip(r.Item), id } : null; },
  putRoom: async room => { await ddb.send(new PutCommand({ TableName: T, Item: { ...room, id: "R#" + room.id, ttl: ttl() } })); },
  delRoom: async id => { await ddb.send(new DeleteCommand({ TableName: T, Key: { id: "R#" + id } })); },
  setState: async (id, rev, state) => {
    try {
      await ddb.send(new UpdateCommand({
        TableName: T, Key: { id: "R#" + id },
        UpdateExpression: "SET #s = :s, rev = :n", ConditionExpression: "rev = :r",
        ExpressionAttributeNames: { "#s": "state" }, ExpressionAttributeValues: { ":s": state, ":r": rev, ":n": rev + 1 }
      }));
      return rev + 1;
    } catch (e) { if (e.name === "ConditionalCheckFailedException") return null; throw e; }
  },
  addMember: async (id, c, v) => {
    try {
      await ddb.send(new UpdateCommand({ TableName: T, Key: { id: "R#" + id }, UpdateExpression: "SET conns.#c = :v", ConditionExpression: "attribute_exists(id)", ExpressionAttributeNames: { "#c": c }, ExpressionAttributeValues: { ":v": v } }));
    } catch (e) { if (e.name !== "ConditionalCheckFailedException") throw e; }
  },
  delMember: async (id, c) => {
    try {
      await ddb.send(new UpdateCommand({ TableName: T, Key: { id: "R#" + id }, UpdateExpression: "REMOVE conns.#c", ConditionExpression: "attribute_exists(id)", ExpressionAttributeNames: { "#c": c } }));
    } catch (e) { if (e.name !== "ConditionalCheckFailedException") throw e; }
  },
  getConn: async c => strip((await ddb.send(new GetCommand({ TableName: T, Key: { id: "C#" + c } }))).Item),
  putConn: async (c, v) => { await ddb.send(new PutCommand({ TableName: T, Item: { ...v, id: "C#" + c, ttl: ttl() } })); },
  delConn: async c => { await ddb.send(new DeleteCommand({ TableName: T, Key: { id: "C#" + c } })); },
};

export const handler = async event => {
  const rc = event.requestContext;
  const api = new ApiGatewayManagementApiClient({ endpoint: `https://${rc.domainName}/${rc.stage}` });
  const net = {
    send: async (id, msg) => {
      try { await api.send(new PostToConnectionCommand({ ConnectionId: id, Data: JSON.stringify(msg) })); return true; }
      catch (e) { if (e.name === "GoneException" || e.$metadata?.httpStatusCode === 410) return false; throw e; }
    }
  };
  const type = rc.routeKey === "$connect" ? "connect" : rc.routeKey === "$disconnect" ? "disconnect" : "message";
  await handle({ type, conn: rc.connectionId, body: event.body }, db, net);
  return { statusCode: 200 };
};
