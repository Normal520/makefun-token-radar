# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Normal520/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Normal520/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

读取 DefiLlama 快照，筛出尚未登记代币的协议，按 implied value 排名，并为每个协议给出可执行的 farm 步骤。Reads a DefiLlama snapshot, filters protocols with no registered token, ranks them by implied value, and gives executable farm steps for each protocol.

## Run it

Requires Node 22.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot 路径>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=02p3hej7&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
