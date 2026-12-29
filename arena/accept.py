"""Offline phase-one acceptance. Only fixed fixtures and synthetic ledger rows."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
RUN = ['bash', 'arena/run.sh']
RULES, ENGINE = 'v7.3.0', '0.23.0'
COUNTS = {'train':3947, 'probe':464, 'holdout':501}
UNSEEN = {'decks':257, 'teams':255}
REQUIRED = set('''identity main replay stability endings fair hidden resume contract tactics injected combos
    resources position ledger stats aa ab repeat standard markdown interrupt partial guard finish endphase replacements initiative conversion opportunity opening chains elements'''.split())
SPLITS = {
    'train':'4f88ef536e1d4df591b21e589cfedef1ee90c522951c99abcea5970ad5797fe1',
    'probe':'c7b5a7ad39bdbd886132442d067e902c331282e25b6eddb823dabf5f736c5ba6',
    'holdout':'8b5fe30717d601d0855c5a505626b8b287abcf696b0a629e0f73c6e6c96c0ba6',
}
BASELINE = set('''mulligan lead forcedReplacement retainCheap forcedDice reroll tune noWaste
    alignedReroll payMixed keepOmni melt reaction shield overload burning breakFreeze shieldReaction
    charging omniBurst frozenBurst burst specialBurst specialShort burstShortDice switch fastSwitch
    fastChain tuneThenMelt lethal shieldSurvival killNotWin summonFinish summon initiative summonShield
    summonLastUse endReaction'''.split())
OUTSIDE = [
    '未穷举全部角色、卡牌组合和任意长局；长局为脚本控制、真实引擎结算。',
    '未测真机 WebView 线程、后台任务重派、强杀恢复和设备性能；本轮只验证核心函数及协作中断。',
    '未用留出池对局，未测泛化棋力。未训练、采集训练样本、构建或发布应用。',
    '未做全仓类型检查、历史来源全量复核或安卓端到端验收。',
]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def last_json(text):
    return json.loads(text.strip().splitlines()[-1])


def identity(text):
    row = json.loads(text)
    require(row['rules']=='7.3.0' and row['keys']==4912 and row['bili']==119 and row['variants']==14736, '构筑版本、总数或变体不符')
    require(row['counts']==COUNTS and row['unseen']==UNSEEN and row['digests']==SPLITS, '指纹分池或池内顺序漂移')
    return '4,912 指纹，14,736 次牌组码核对；三池 3947 / 464 / 501，未见阵容 255 种'


def referee(text):
    row = json.loads(text)
    require(row['version']==RULES and row['aa']['engine']==ENGINE and row['pool']=='probe', '版本或开发池不符')
    require(row['counts']==COUNTS and row['unseen']==UNSEEN, '裁判分池不符')
    require(row['openings']==20 and row['fastGames']==20 and row['totals']['games']==12, '裁判回归数量不符')
    require(row['search']['lines']==16 and row['search']['candidates']==8 and row['search']['cutoffs']>0, '定额推演或截断检查缺失')
    require(row['totals']['excludedPairs']==0 and row['failures']['excludedPairs']==4, '异常数不符')
    require(len(row['pairs'])==6 and all(len(p)==2 for p in row['pairs']), '镜像数量不符')
    for pair in row['pairs']:
        for g in pair:
            require(g['rules']==RULES and g['engine']==ENGINE and g['status']=='ok' and g['first']==g['actualFirst'], '首动或规则错配')
            require(re.fullmatch('[0-9a-f]{64}',g['trace']), '缺轨迹摘要')
    return f'{RULES} / {ENGINE}；20 次开局、12 局镜像、20 局快速，8 候选 × 2 条推演'


def stability(text):
    row = json.loads(text)
    bad, mixed = row['excluded'], row['mixed']
    require(bad['errors']==dict.fromkeys(['illegal','payment','io','engine','timeout','aborted'],2), '六类故障数量不对')
    require(bad['excludedPairs']==6 and bad['games']==0 and mixed['games']==2 and mixed['draws']==1, '故障入账或守恒错误')
    require(row['lateReplies']==row['preCancelled']==2, '取消检查缺失')
    return '6 类故障各 2 局，全部排除；合成混合账、预取消与迟到回复通过'


def endings(text):
    row = json.loads(text)
    require(row['rules']==RULES and row['engine']==ENGINE and row['cutoffPhase']=='action', '截断不能记平')
    draws, specials = row['draws'], row['specials']
    require(len(draws)==4 and {(d['index'],d['first']) for d in draws}=={(0,0),(0,1),(1,0),(1,1)}, '长局缺阵容或先手')
    require(all(d['phase']=='gameEnd' and d['winner'] is None and d['actionRounds']==14 and d['terminalRound']==15
                and d['actions']==28 and d['handCap']==10 and d['emptyPiles'] for d in draws), '非真实上限平局')
    require(len(specials)==4 and {(s['first'],s['shielded'],s['winner'],s['hp']) for s in specials}==
            {(0,False,0,0),(0,True,None,1),(1,False,1,0),(1,True,None,1)}, '终局结算顺序不符')
    return '4 局从开局打至上限平局（14 个行动回合、终局计数 15）；4 个末轮召唤/超载/护盾场景；截断单列'


def hidden(text):
    rows = [json.loads(line) for line in text.splitlines()]
    require([r['who'] for r in rows]==[0,1], '缺座位')
    for row in rows:
        require(row['unchanged'] and row['hiddenCases']==6 and row['cache']==row['visible']=='pass', '隐区差异或反例失败')
        require(row['effects']==[332004,332044,300008,300009] and row['ponder']==2 and row['rollouts']==2*row['candidates']>0, '缺机制或定额统计')
    return '双座位 12 项隐藏扰动；抽取、交换、沉底、回收、缓存、定额后台推演及可见反例'


def tactics(text):
    row = last_json(text)
    ids = [r['name'] for r in row['results']]
    missing = BASELINE-set(ids)
    failures = {r['name'] for r in row['results'] if r['pass'] is not True}
    require(not (missing or failures or row['failed'] or row['regressions']),
            f'缺题 {sorted(missing)}；旧题退化 {sorted(failures & BASELINE)}；新题失败 {sorted(failures-BASELINE)}')
    require(row['version']==RULES and len(ids)==len(set(ids))==row['passed']==row['total'] and len(row['groups'])>=7,'题号、分组或通过数不符')
    return f'旧题 {len(BASELINE)} 道，新增 {len(ids)-len(BASELINE)} 道，无缺题或退化'


def injected(text):
    row = last_json(text)
    require(row['failed']==row['regressions']==['melt'] and row['passed']==row['total']-1 and
            {r['name'] for r in row['results']}>=BASELINE and [r['name'] for r in row['results'] if not r['pass']]==['melt'],'未识别预期退化')
    return '故意令 melt 失败，进程退出 1，精确识别旧题退化（不计入正常战术通过数）'


def ledger(text):
    lines = text.strip().splitlines()
    require(lines[-1]=='PASS: synthetic ledger, lab, hub, rollback and old storage', '未完成隔离合成账本验证')
    require(json.loads(lines[-2])==dict(games=8,appearances=16,wins=6,draws=2,rejected=3,rollback=True),'账本未守恒')
    return '临时 Chromium，合成 8 局 / 16 次出场；版本、明牌隔离、重导、3 项拒绝与存储回滚；180 成品摘要匹配'


def lines_matching(pattern, count, note):
    def validate(text):
        matches = re.findall(pattern,text,re.M)
        require(len(matches)==len(set(matches))==count and 'FAIL' not in text, f'完整证据应为 {count} 项')
        return note
    return validate


def combos(text):
    names = {'charge','transfer','short','save burst','tune burst','double tune','melt',
             'no discard','no energy','no spare dice','direct melt'}
    rows = re.findall(r'^PASS ([01]) (.+?) \[',text,re.M)
    require(len(rows)==len(set(rows)) and 'FAIL' not in text and
            all({n for s,n in rows if s==seat}>=names for seat in '01'),'缺组合或座位')
    return f'11 组基线双座位组合，共 {len(rows)} 项'


def finish(text):
    expected = set('''direct knockout backline sweep core icicle iceShield iceMelt iceFast iceNormal
        escape overload shieldSafe initiative safeEnd healFirst healCounter winBeforeCounter counterLoss
        counterShield trapLoss trapSpent guoba foodOrLose counterFoodShort chargedEscape selfDamage
        belowCost iceNoPay coreCounter'''.split())
    controls = set('counterLoss trapLoss healCounter coreCounter escape overload foodOrLose selfDamage belowCost'.split())
    output = json.loads(text)
    results = output['results']
    require(output['rules']==RULES and len(results)==len({(r['name'],r['who']) for r in results}),'攻防题版本或题号重复')
    for seat in [0,1]:
        rows = [r for r in results if r['who']==seat]
        require({r['name'] for r in rows}>=expected,'缺攻防基线题或座位')
        require({r['name'] for r in rows if 'alternative' in r}>=controls,'缺强制动作实测对照')
        require(all(r['moves'] and r['decisions'] and r['winner'] is not False for r in rows),'缺动作或出现意外败局')
    return f'攻防斩杀 {len(expected)} 题双座位，另有 {2*len(controls)} 次强制动作真实结算对照'


def endphase(text):
    expected = set('''chain reverseChain frost frostmelt piercing spentShield surviveShield barrier
        barrierShort cathedralFirst cathedralLate selfStatus ownFirst otherFirst healSummon lastRound
        lastLethal handSave noDanger direct paidHeal healStatus initiativeWin hiddenReply notLast
        reactionShield remainingUse'''.split())
    output = json.loads(text)
    rows = output['results']
    require(output['rules']==RULES and output['unknownChecks']>=6,'结束推演版本或未知回退检查缺失')
    require(len(rows)==len({(r['name'],r['who']) for r in rows}),'重复结束题')
    for seat in [0,1]:
        require({r['name'] for r in rows if r['who']==seat}>=expected,'缺结束题或座位')
    alternatives = 0
    for row in rows:
        for key,actual in [('forecast',row['end']),('alternative',row['chosen'])]:
            if key=='alternative':
                if not actual['first']['key'].startswith(('switch:','card:')):
                    continue
                alternatives+=1
            projected=row['chosen'][key] if key=='alternative' else row[key]
            require(projected['status']=='estimated' and all(projected[k]==actual[k] for k in
                    ['winner','terminal','next','round','hp','active']),f"结束推演与实测不符：{row['name']}")
    require(alternatives>=30,'替代行动实测不足')
    return f'通用结束推演 {len(rows)} 个双座位场景、{alternatives} 条换人/治疗对照；未知、隐藏扰动与非法目标检查通过'


def replacements(text):
    expected=set('''frailFirst reactionTrap reverseTrap foeChoice both pierce trade lastUse reply
        planned pierceHeal paidBench doubleFall foeFirst'''.split())
    output=json.loads(text)
    rows=output['rows']
    require(output['rules']==RULES and len(rows)==len({(r['name'],r['who']) for r in rows}),'换人版本或重复题')
    for seat in [0,1]:
        require({r['name'] for r in rows if r['who']==seat}>=expected,'缺换人题或座位')
    for r in rows:
        f=r['forecast']
        require(f['status']=='estimated' and f['lines']==len(r['paths']) and any(
            all(f[k]==p[k] for k in ['hp','active','summons','winner']) for p in r['paths']),'缺真实分支对照')
        if r['name'] in ['both','foeFirst']:
            require(f['lines']==4 and f['hp']==r['actual']['hp'],'双边换人路径不完整')
        if r['name']=='reply':
            seat=r['who']
            require(f['opponent']=='assume-end' and r['changed']['hp'][seat]==[0,4,1] and
                    r['noEntry']['hp'][seat]==[0,0,3] and r['pass']['picks'][0]['id']!=r['attack']['picks'][0]['id'] and
                    r['stale']['winner']==1-seat and r['attack']['winner'] is None,'结束边界重算或过期提示负控失败')
        if r['name']=='trade':
            require(len(r['swaps'])==2 and r['actual']['first']['key']=='end','缺换命对照')
    return f"换人 {len(rows)} 个双座位场景，{sum(len(r['paths']) for r in rows)} 条真实路径，含穿透、后台救援、敌方应答和次数"


def initiative(text):
    expected=set('burst exact low immediate short survive tooHigh dice hand ended last delayed automatic safeAttack'.split())
    out=json.loads(text)
    rows=out['rows']
    require(out['rules']==RULES and len(rows)==len({(r['name'],r['who']) for r in rows}),'先手题版本或重复')
    for seat in [0,1]:
        require({r['name'] for r in rows if r['who']==seat}>=expected,'缺先手题或座位')
    for r in rows:
        who,line,actual=r['who'],r['line'],r['actual']
        require(line['dice']=='synthetic-omni' and all(line[k]==r['end'][k] for k in
                ['roll','free','terminal','winner']),'首动条件与脚本不符')
        if r['name'] in ['burst','exact','low']:
            require(actual['first']['key']=='end' and actual['winner']==who and len(r['attacks'])==2 and
                    all(a['winner']==1-who for a in r['attacks']) and r['ordinary']['winner'] is None,'缺先手正反对照')
        elif r['name'] in ['delayed','automatic']:
            require(line['roll']==who and line['free']!=who,'误把投骰先手当作自由行动')
        else:
            require(actual['first']['key'].startswith('skill:'),'不应抢先手')
    return f'先手 {len(rows)} 个座位场景；投骰和自由行动分开，含预备技能、末轮、普通骰色及隐藏扰动'


def conversion(text):
    expected=set('''burst exact low aligned talent triple omniThree four one two direct cheaper shortCards
        shortDice shortEnergy keepLegend spare noFinish cryo electro geo'''.split())
    out=json.loads(text)
    rows=out['rows']
    require(out['rules']==RULES and len(rows)==len({(r['name'],r['who']) for r in rows}),'资源题版本或重复')
    for seat in [0,1]:
        require({r['name'] for r in rows if r['who']==seat}>=expected,'资源题或座位缺失')
        require(sum(r['who']==seat for r in out['controls'])==4,'缺重投负控')
    for r in rows:
        a=r['actual']
        tunes=[m for m in a['moves'] if m['discard'] is not None]
        if r['name'] in ['shortCards','shortDice','shortEnergy','keepLegend','noFinish']:
            require(not tunes and a['winner'] is None,'资源不足或不斩杀时过度调和')
        else:
            require(a['winner']==r['who'] and a['hp']==0,'未实际斩杀')
        if r['name'] in ['burst','exact','low','aligned','talent']:
            expected_hold=r['who'] if r['name'] in ['burst','exact','low'] else None
            require(a['first']=='end' and r['hold']['winner']==expected_hold and a['rolled']==r['hold']['rolled'] and
                    a['returned'] and len(tunes)==1,'缺同骰不重投对照')
        if r['name'] in ['triple','omniThree','four','spare','cryo','electro','geo']:
            require(len(tunes)==(4 if r['name']=='four' else 3),'长调和未实际执行')
    return f'重投与调和 {len(rows)} 个座位场景，四种元素，另有 8 项重投控制与逐步支付断言'


def opportunity(text):
    out=json.loads(text)
    rows=out['rows']
    expected=set('''convert reverse four scarce only omni discount reduced normal skill burst charge
        chargeTune cryo geo direct easy noBenefit short noCharge insufficient'''.split())
    require(out['rules']==RULES and len(rows)==len({(r['name'],r['who']) for r in rows}),'版本或题号错误')
    for seat in [0,1]:
        require({r['name'] for r in rows if r['who']==seat}>=expected,'缺出牌机会成本题或座位')
    for r in rows:
        a=r['actual']
        require(a['moves'] and r['forced']['moves'] and r['discard']['moves'],'缺强制分支')
        if r['name'] in ['short','noCharge','insufficient']:
            require(a['winner'] is None and a['moves'][0]['kind']=='useSkill','不足时浪费资源')
        else:
            require(a['winner']==r['who'] and a['hp']==0,'未实际清场')
        if r['name'] in ['convert','four','discount','normal','omni','cryo','geo']:
            require(len(a['kept'])>len(r['discard']['kept']),'未节省手牌')
    return f'出牌与调和 {len(rows)} 个座位场景；强制出牌、弃牌、暗区扰动与即时清场对照'


def paired_cases(text, names):
    rows=json.loads(text)
    expected={(name,i) for name in names.split() for i in (0,1)}
    require(len(rows)==len(expected) and {(r['name'],r['who']) for r in rows}==expected,'缺题、重复或座位不全')
    for r in rows:
        if 'actual' in r:
            winner=1-r['who'] if r['name'].startswith('short') else r['who']
            require(r['actual']['winner']==r['forced']['winner']==winner and r['discard']['winner']==1-r['who'],'胜者不符')
    return f'{len(rows)} 个双座位场景，逐题断言通过'


def compare(text, names, blocks):
    row = json.loads(text)
    require([a['name'] for a in row['arms']]==names and row['plannedBlocks']==blocks and row['pool']=='probe', '版本或组数错误')
    require(row['totals']['games']==4*blocks and row['totals']['excludedPairs']==0 and len(row['pairs'])==2*blocks, '对照不完整')
    if names[0]==names[1]:
        require(row['arms'][0]==row['arms'][1] and all(a['trace']==b['trace'] for a,b in row['pairs']),'A/A 不对称')
    return f'{names[0]} / {names[1]}，{blocks} 个四局组'


def standard(text):
    row = json.loads(text)
    require(row['schema']=='arena-report/1' and row['context']['engine']==ENGINE and row['context']['rules']==RULES, '报告版本不符')
    aa, ab = row['comparisons']
    require(aa['estimate']['mean']==0 and aa['estimate']['ci95'] is None and aa['estimate']['n']==1,'A/A 得分或区间错误')
    require(ab['estimate']['n']==2 and ab['estimate']['ci95']==[-1,1] and ab['audit']['scoredGames']==8,'组级区间不符')
    for group,times in zip(row['comparisons'],row['timing'],strict=True):
        require(group['audit']['discardedGames']==0 and not group['audit']['duplicates'],'缺失、重复或异常组')
        for arm,h in zip(group['byArm'],times,strict=True):
            require(h['all']['n']==arm['rpc']['all']>0 and 0<=h['all']['p50Ms']<=h['all']['p95Ms'],'RPC 统计错误')
    return 'A/A 组差 0，单组不估区间；180/current 两组 95% 区间为 [−1, 1]，不足以判断棋力'


def interrupted(text):
    row = json.loads(text)
    require(row['totals'] is None and row['pairs'][-1][-1]['category']=='aborted','中断没有留下诊断')
    return '测试子进程向自身发 SIGINT，退出 130，保留未完成对照'


def partial(text):
    audit = json.loads(text)['comparisons'][0]['audit']
    require(audit['scoredGames']==0 and audit['errors']['aborted']==1 and audit['excluded']==1,'中断被计分')
    return '残组报告退出 1，主动中止 1 次，计分 0 局'


def run_process(cmd, env):
    # Use a separate process group: on timeout a shell pipeline must not leave
    # a Node referee running. Never signal the caller's group.
    with subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                          start_new_session=True,text=True) as child:
        try:
            out, err = child.communicate(timeout=240)
        except (subprocess.TimeoutExpired,KeyboardInterrupt):
            os.killpg(child.pid,signal.SIGKILL)
            child.communicate()
            raise
        return child.returncode,out,err


class Acceptance:
    def __init__(self, directory):
        self.directory = directory
        self.rows = {}
        self.env = {k:v for k,v in os.environ.items() if not k.startswith('ARENA_') and k not in
                    ('NODE_OPTIONS','PYTHONOPTIMIZE','UPDATE_SOURCES','NODE_TEST_CONTEXT')}

    def file(self, name):
        return self.directory / (name+'.out')

    def check(self, name, title, cmd, validate, *, needs=(), expected=0, **env):
        require(name not in self.rows,'重复验收项')
        row = self.rows[name] = dict(title=title,status='未测',reason='')
        pending = [key for key in needs if self.rows[key]['status']!='通过']
        if pending:
            row['reason'] = '前置项未通过：'+', '.join(pending)
            return
        try:
            code,out,err = run_process(cmd,self.env | env)
            row['exit'] = code
            self.file(name).write_text(out)
            row['sha256'] = hashlib.sha256(out.encode()).hexdigest()
            if err:
                (self.directory / (name+'.err')).write_text(err)
            if name=='tactics' and code and out.strip():
                validate(out)  # Retain regression ids even on a nonzero exit.
            require(code==expected, f'退出码 {code}，预期 {expected}；详见 {name} 的输出')
            require(out.strip(), '无输出证据')
            row['reason'] = validate(out)
            require(row['reason'], '无验证结果')
            row['status'] = '通过'
        except (ValueError,KeyError,TypeError,IndexError,AttributeError,OSError,subprocess.TimeoutExpired) as exc:
            row.update(status='失败',reason=f'{type(exc).__name__}: {exc}'[:320])
        print(name,row['status'],row['reason'],file=sys.stderr,flush=True)

    def suite(self):
        check = self.check
        check('guard','A8 验收器负控',[sys.executable,'-B','arena/accept_test.py'],
              lines_matching(r'^PASS gate negative controls: 4$',1,'错误退出、缺证据、依赖阻断、缺题及预期失败识别'))
        check('identity','A4 指纹和分池',RUN+['identity'],identity)
        check('main','A1–A4 基础裁判',RUN,referee)
        check('replay','A1 裁判全输出复现',RUN,self.replay,needs=['main'])
        check('stability','A3 故障与守恒',RUN+['stability'],stability)
        check('endings','A3 长局与终局',RUN+['endings'],endings)
        check('fair','A5 可见信息',RUN+['fair'],lines_matching(r'^fair ([01]) 8 16$',2,'双座位独立请求及明暗牌隔离'))
        check('hidden','A5 暗牌专项',RUN+['hidden'],hidden)
        check('resume','A5 恢复',RUN+['resume'],lines_matching(r'^PASS seat ([01]) first actions 9 families 5$',2,'每座位 9 个首手、5 类动作，恢复后真实后果一致'))
        check('contract','A5 输入隔离',RUN+['contract'],lines_matching(r'^PASS synthetic contract: 12 rejections$',1,'合成输入拒绝 12 种错例'))
        check('tactics','A6 战术基线',RUN+['tactics'],tactics)
        check('injected','A6 退化负控',RUN+['tactics'],injected,expected=1,ARENA_INJECT_FAILURE='melt')
        check('combos','A6 连续行动',RUN+['combos'],combos)
        check('finish','B8–B9 攻防与结束',RUN+['finish'],finish)
        check('endphase','B9 通用结束阶段推演',RUN+['endphase'],endphase)
        check('replacements','B9 强制换人与连锁风险',RUN+['replacements'],replacements)
        check('initiative','B9 主动结束与下轮首动',RUN+['initiative'],initiative)
        check('conversion','B4–B5 先手重投与连续调和',RUN+['conversion'],conversion)
        check('opportunity','B5 弃牌机会成本',RUN+['opportunity'],opportunity)
        check('opening','B2–3 留牌、首发与天赋构筑',RUN+['opening'],lambda t:paired_cases(t,'fire ice water sameColor cheap'))
        check('elements','B6 元素附着与反应',RUN+['elements'],lambda t:paired_cases(t,'plain melt vapor overload freeze conduct swirl crystal burn charge bloom quicken'))
        check('chains','B5–8 两牌联动、能量与反杀残局',RUN+['chains'],lambda t:paired_cases(t,'chargeBoost convertBoost convertCharge convertSkill discountCharge lastChance reverse meltRace shortDice shortEnergy'))
        check('resources','A6 起手和支付',RUN+['resources'],lines_matching(r'^PASS (?:mulligan 3, support retained, lead affinity, two-skill reroll|seat [01] engine .* follow-up damage 3)$',3,'留牌、首发、重投与双座位支付'))
        check('position','A6 局面',RUN+['position'],lines_matching(r'^PASS position seat ([01]) payment, hand identity, hidden zones, energy, freeze, counters, lethal$',2,'双座位能量、冻结、计数、致命威胁等'))
        check('ledger','A4 合成记账',[sys.executable,'-B','arena/ledger.py'],ledger)
        check('stats','A7 离线报告',['node','--test','--test-reporter=tap','arena/report.test.mjs'],self.stats)
        check('aa','A2 同版镜像',RUN+['compare','current','current'],lambda t:compare(t,['current','current'],1))
        ab = RUN+['compare','180','current']
        check('ab','A7 多版本',ab,lambda t:compare(t,['180','current'],2),ARENA_BLOCKS='2')
        check('repeat','A1 跨进程复现',ab,self.repeat,needs=['ab'],ARENA_BLOCKS='2')
        inputs = [str(self.file(k)) for k in ['aa','ab']]
        check('standard','A7 标准报告',RUN+['report',*inputs],standard,needs=['aa','ab'])
        check('markdown','A7 可读报告',RUN+['report','--md',*inputs],self.markdown,needs=['standard'])
        hook = 'process.on("newListener",n=>{if(n==="SIGINT")setImmediate(()=>process.kill(process.pid,"SIGINT"))})'
        check('interrupt','A3 信号中断',RUN+['compare','current','current'],interrupted,expected=130,
              NODE_OPTIONS='--import=data:text/javascript,'+quote(hook,safe=''))
        check('partial','A7 中断报告',RUN+['report',str(self.file('interrupt'))],partial,needs=['interrupt'],expected=1)

    @staticmethod
    def stats(text):
        totals = {k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$',text,re.M)}
        require(totals.get('tests',0)==totals.get('pass',0)>=13 and all(totals.get(k)==0 for k in
                ['fail','cancelled','skipped','todo']), '报告测试数不足或有跳过')
        return f"离线报告 {totals['pass']} 项；混版、重导、区间、延迟和 CLI 故障断言通过"

    def replay(self,text):
        require(text==self.file('main').read_text(),'独立进程基础裁判结果不一致')
        return '基础裁判独立进程完整输出逐字节一致，包含定额搜索、故障分类和快速回归摘要'

    def repeat(self,text):
        left,right = json.loads(self.file('ab').read_text()),json.loads(text)
        for x in [left,right]:
            require(len(x.pop('timingUs'))==4,'缺镜像计时')
        require(left==right,'去掉耗时后原始结果或轨迹摘要不一致')
        return '独立进程重跑 8 局，去掉耗时后所有字段及轨迹摘要一致，不重复入账'

    def markdown(self,text):
        digest = json.loads(self.file('standard').read_text())['digest']
        require(re.fullmatch('[0-9a-f]{64}',digest) and digest in text and '样本不足' in text and 'p95' in text,'可读报告与 JSON 不符')
        return 'Markdown 与 JSON 确定性摘要匹配'

    def finish(self):
        for name in sorted(REQUIRED-self.rows.keys()):
            self.rows[name] = dict(title=name,status='未测',reason='未执行，检查命令清单或中断情况')
        for name,row in self.rows.items():
            if row['status']=='通过':
                path = self.file(name)
                if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest()!=row['sha256']:
                    row.update(status='失败',reason='输出证据丢失或已变动')
        counts = {s:sum(r['status']==s for r in self.rows.values()) for s in ['通过','失败','未测']}
        ok = counts['通过']==len(self.rows) and self.rows.keys()==REQUIRED
        summary = dict(schema='arena-accept/1',passed=ok,counts=counts,checks=self.rows,outside=OUTSIDE)
        (self.directory/'accept.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
        lines = ['# 七圣召唤 AI 2.0｜基础裁判回归与第二阶段攻防专项','',
                 f"**{'通过' if ok else '未通过'}** · 必验项通过 {counts['通过']}，失败 {counts['失败']}，未测 {counts['未测']}。",'',
                 '范围：固定开发场景和隔离合成验证。预期失败的负控只有在退出码和诊断同时符合预期时才算通过。','']
        for r in self.rows.values():
            lines.append(f"- **{r['status']} · {r['title']}**：{r['reason']}")
        lines += ['', '## 未测边界（不计入本阶段必验项）','', *['- '+s for s in OUTSIDE]]
        (self.directory/'accept.md').write_text('\n'.join(lines)+'\n')
        paths = sorted(p for p in self.directory.iterdir() if p.is_file())
        (self.directory/'SHA256SUMS').write_text(''.join(f'{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n' for p in paths))
        return ok


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,help='必须为尚不存在的输出目录')
    args = parser.parse_args()
    if args.out:
        directory = args.out.resolve()
        directory.mkdir()
    else:
        directory = Path(tempfile.mkdtemp(prefix=ROOT.name+'-accept-',dir=ROOT.parent))
    print(directory,flush=True)
    runner = Acceptance(directory)
    try:
        runner.suite()
    except KeyboardInterrupt:
        for row in runner.rows.values():
            if not row['reason']:
                row['reason'] = '主动中断'
        runner.finish()
        sys.exit(130)
    sys.exit(0 if runner.finish() else 1)
