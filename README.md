# HeatLedge

[Try the interactive tool / 在线体验](https://loaff123.github.io/heatledge/)

At a 20 K minimum temperature gap, a conventional heat cascade gives 1,270 kW of recovery for the example plant. Three forbidden stream pairs bring the target down to 1,185 kW. Allowing Drain → Dryer recovers all 85 kW of the difference in this model. Allowing Oil → Wash alone changes nothing.

Use this offline tool to screen heat integration options before exchanger design. It calculates the full curve over continuous temperature gaps, finds the largest gap within a heating ceiling and provides an allocation and a matching upper bound. All calculations run on your device. No runtime packages, tracking, uploads or external assets.

## Run

Use Node 24 from this directory. The example is synthetic. All commands work offline.

```sh
node cli.mjs demo
node cli.mjs example.json --csv > allocation.csv
node --test test.mjs
```

The first command gives 1,185 kW recovered, 210 kW external heating and 105 kW cooling. The 250 kW heating ceiling allows a maximum gap of 33 K. Read [the complete output](evidence/demo.json). Use `-` for JSON on stdin or `batch` for a JSON array. The exact gap limit is a fraction string or null when infeasible.

For a local browser session run `python3 -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000/ . The dashed curve allows all pairs. The solid one enforces the matrix. Green shading marks gaps within the heating ceiling. Click the plot or use the slider with arrow keys. Activate a matrix cell with Enter or Space to change permissions. A cross means blocked, a zero means available but unused in this allocation. Check the target lists the slices that limit recovery. Download inputs before refreshing.

Choose **Edit streams** to paste four columns from a spreadsheet, without headers. Use integer inlet and outlet temperatures in °C and heat capacity rate in kW/K. Commas and tabs work. Two-column rows replace the blocked list, hot ID first. Omitting these rows permits every pair. This sheet replaces all streams and restrictions and retains the current gap settings. JSON mode accepts the complete [input](example.json). Drafts are separate. Apply the active one.

```text
Vent,140,65,2
Oil,155,35,5
Drain,205,25,3
Wash,20,155,1
Feed,30,105,6
Dryer,10,145,6
Oil,Wash
Vent,Dryer
Drain,Dryer
```

Single gains cannot be added. In **Two linked changes**, allowing A → Y or B → X individually adds zero. Allow both to gain 400 kW. In **Four streams**, divide duties by two to compare with the published example.

## Boundaries

1–8 streams per side. IDs start with an ASCII letter followed by up to 15 letters, digits, underscores or hyphens. Temperatures are −200 to 1200 °C, rate 1–1000 kW/K. Use integers for all inputs. The sweep runs from zero to `max` (1–100 K), the ledger uses `at` within that range. The heating ceiling `budget` is 0–11,200,000 kW. Scale all rates and the ceiling by the same factor to use decimal rates if the resulting integers fit.

Steady operation, constant rates, arbitrary splitting, no phase changes, no loss, ample external utilities. This is a heat balance target. Equipment count, finite area, piping, pressure, fouling, isolation requirements and cost need a separate engineering study. A calculated gain never authorises a physical connection. A zero gap can be a limiting ideal. No measured plant savings are claimed.

[Technical report and reproduction](REPORT.md) · [MIT](LICENSE)

## 简体中文

默认模拟工厂在 20 K 最小换热温差下，常规热级联给出的回收量为 1270 kW。加入三条禁配后降至 1185 kW，需外供热 210 kW、外供冷 105 kW。单独开放 Drain → Dryer 可在模型中补回 85 kW。仅开放 Oil → Wash 没有增益。外供热上限为 250 kW 时，最大允许温差为 33 K。

在源码目录用 Node 24 运行 `node cli.mjs demo`，用 `node cli.mjs example.json --csv` 导出分配。执行 `node --test test.mjs` 复测。网页使用上方静态服务命令，默认英文，右上角可切换简体中文。全部计算在浏览器完成，刷新前请保存输入。

实线表示当前限制下的回收上限，虚线表示全开放，绿色区间满足外供热预算。拖动滑块或用方向键调整温差，按回车或空格切换配对。叉号表示禁配，零表示允许但本方案没有分配。展开“核对计算依据”可查最小割、精确分段和温段明细。单项增量不可直接相加。“两项联动”中分别开放 A → Y 或 B → X 都无收益，同时开放可增加 400 kW。

编辑时可直接粘贴上面的表格，无表头，用制表符或逗号分列。四列依次为编号、入口与出口温度、热容流率。两列为热流和冷流的禁配编号。整表替换原有物流和禁配，省略禁配行将全部开放。用 JSON 可同时更改温差范围。两个草稿独立，仅应用当前页。

每侧 1 至 8 股物流，温度 −200 至 1200 °C，热容流率 1 至 1000 kW/K，扫描上限 1 至 100 K。输入均取整数，曲线保留分数断点。小数热容流率可将所有流率及外供热预算同比放大为整数，再按相同比例还原功率。模型假定稳态、恒定热容流率和任意分流，忽略相变与散热。结果用于方案筛选。设备面积、管线、安全隔离、压降与经济性需另行核验。示例不代表现场节能实测。
