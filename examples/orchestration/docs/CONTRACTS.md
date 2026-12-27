# CONTRACTS · 失锁暂停示例

## 3. 事件表

## 4. 模块表

## 5. 数据接口

```luna-interface
{
  "type": "interface",
  "name": "player-state",
  "version": 1,
  "producer": "D4",
  "consumers": [
    "D5"
  ],
  "schema": {
    "type": "object",
    "required": [
      "hp",
      "state"
    ],
    "properties": {
      "hp": {
        "type": "integer",
        "minimum": 0
      },
      "state": {
        "enum": [
          "playing",
          "paused",
          "dead"
        ]
      }
    },
    "additionalProperties": false
  }
}
```
