"""갑코딩 WMS 데모용 가상 데이터 생성기. 기준일 2026-11-28, 고정 시드."""
import json, random, os
from datetime import date, timedelta

random.seed(20261128)
BASE = date(2026, 11, 28)
OUT = os.path.join(os.path.dirname(__file__), '..', 'data')

def d(off):
    return (BASE + timedelta(days=off)).isoformat()

def save(name, obj):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)

company = {
    "name": "갑코딩", "system": "통합물류관리시스템", "systemCode": "WMS", "version": "3.0.0",
    "baseDate": BASE.isoformat(),
    "address": "경기도 평택시 포승읍 물류단지로 100", "tel": "031-000-1000", "logo": "assets/logo.png"
}

centers = [
    {"code": "PT1", "name": "평택 1센터", "address": "경기도 평택시 포승읍 물류단지로 100", "manager": "한도윤",
     "warehouses": [{"code": "A", "name": "A창고", "type": "상온 랙"}, {"code": "B", "name": "B창고", "type": "소형부품 선반"}, {"code": "C", "name": "C창고", "type": "중량물 랙"}]},
    {"code": "IC2", "name": "이천 2센터", "address": "경기도 이천시 마장면 유통로 55", "manager": "오세린",
     "warehouses": [{"code": "D", "name": "D창고", "type": "상온 랙"}, {"code": "E", "name": "E창고", "type": "케미컬 전용"}]}
]
wh_center = {"A": "PT1", "B": "PT1", "C": "PT1", "D": "IC2", "E": "IC2"}

users = [
    {"id": "kimms", "name": "김민수", "title": "대리", "dept": "운영팀", "center": "PT1", "role": "운영관리", "phone": "010-0000-1101"},
    {"id": "leesy", "name": "이서연", "title": "주임", "dept": "입고팀", "center": "PT1", "role": "입고담당", "phone": "010-0000-1102"},
    {"id": "parkjh", "name": "박지훈", "title": "과장", "dept": "재고관리팀", "center": "PT1", "role": "재고담당", "phone": "010-0000-1103"},
    {"id": "choiyj", "name": "최유진", "title": "대리", "dept": "출고팀", "center": "PT1", "role": "출고담당", "phone": "010-0000-1104"},
    {"id": "jeonghn", "name": "정하늘", "title": "사원", "dept": "배송관리팀", "center": "PT1", "role": "배송담당", "phone": "010-0000-1105"},
    {"id": "handy", "name": "한도윤", "title": "센터장", "dept": "평택 1센터", "center": "PT1", "role": "관리자", "phone": "010-0000-1100"},
    {"id": "ohsr", "name": "오세린", "title": "센터장", "dept": "이천 2센터", "center": "IC2", "role": "관리자", "phone": "010-0000-2100"},
    {"id": "yoonjw", "name": "윤재원", "title": "주임", "dept": "운영팀", "center": "IC2", "role": "운영관리", "phone": "010-0000-2101"}
]
user_ids = [u["id"] for u in users]
user_name = {u["id"]: u["name"] for u in users}

vendors = [
    ("V001", "대성부품", "제동"), ("V002", "세진필터", "필터"), ("V003", "우진전장", "전장"), ("V004", "한결화학", "오일·케미컬"),
    ("V005", "동명오토파츠", "엔진"), ("V006", "태성브레이크", "제동"), ("V007", "미래벨트", "엔진"), ("V008", "광명조명", "조명"),
    ("V009", "신화배터리", "전장"), ("V010", "정우타이어", "타이어·휠"), ("V011", "해든오일", "오일·케미컬"), ("V012", "보람케미칼", "오일·케미컬"),
    ("V013", "일신고무", "소모품"), ("V014", "청운모터스", "냉각"), ("V015", "다온산업", "소모품")
]
vendor_names = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권"]
vendors_json = []
for i, (c, n, cat) in enumerate(vendors):
    vendors_json.append({"code": c, "name": n, "type": "공급처", "category": cat,
                         "contact": vendor_names[i] + random.choice(["상훈", "지영", "현우", "수진", "민재", "은지", "태호", "가영"]),
                         "phone": "031-000-%04d" % (2000 + i), "region": random.choice(["경기 화성", "경기 안산", "충남 아산", "경기 시흥", "인천 남동", "충북 음성"]),
                         "leadDays": random.choice([2, 3, 3, 4, 5, 7]), "since": d(-random.randint(400, 2400)), "useYn": "Y"})

cust_raw = ["한빛정비", "서해카센터", "동부모터", "남산오토", "푸른자동차공업사", "미소카정비", "대한모터스정비", "강변오토", "새길자동차",
            "오성카센터", "하늘정비", "명성모터", "제일오토서비스", "우리카클리닉", "백두자동차", "은하오토", "금강정비", "한마음카센터",
            "다올모터스", "정직한정비", "나래오토", "바른카센터", "온누리정비", "태양모터스", "늘봄카센터"]
regions = [("서울 강서", "수도권"), ("서울 송파", "수도권"), ("경기 수원", "수도권"), ("경기 성남", "수도권"), ("경기 용인", "수도권"),
           ("인천 부평", "수도권"), ("경기 평택", "수도권"), ("경기 이천", "수도권"), ("대전 유성", "충청"), ("충남 천안", "충청"),
           ("충북 청주", "충청"), ("강원 원주", "강원"), ("대구 달서", "경상"), ("부산 사상", "경상"), ("광주 광산", "전라")]
customers = []
for i, n in enumerate(cust_raw):
    r = regions[i % len(regions)]
    customers.append({"code": "C%03d" % (i + 1), "name": n, "type": "납품처", "region": r[0], "area": r[1],
                      "contact": random.choice(vendor_names) + random.choice(["정훈", "미경", "성호", "다은", "준혁", "소영", "기현"]),
                      "phone": "010-0000-%04d" % (3000 + i), "grade": random.choice(["A", "A", "B", "B", "B", "C"]),
                      "since": d(-random.randint(200, 2000)), "useYn": "Y"})

carriers = [
    {"code": "T01", "name": "갑코딩익스프레스", "type": "자사 배송", "coverage": "수도권", "tel": "1600-0001", "waybillPrefix": "1"},
    {"code": "T02", "name": "한길로지스", "type": "간선 운송", "coverage": "전국", "tel": "1600-0002", "waybillPrefix": "2"},
    {"code": "T03", "name": "빠른물류", "type": "택배", "coverage": "전국", "tel": "1600-0003", "waybillPrefix": "4"},
    {"code": "T04", "name": "새벽택배", "type": "택배", "coverage": "수도권·충청", "tel": "1600-0004", "waybillPrefix": "5"},
    {"code": "T05", "name": "대로운송", "type": "화물", "coverage": "전국", "tel": "1600-0005", "waybillPrefix": "7"}
]

# 품목: (코드, 이름, 분류, 규격, 단위, 단가, 안전재고, 공급처, 별칭, 창고)
items_raw = [
    ("BP-1001", "브레이크패드 전륜", "제동", "세단 공용", "SET", 38000, 300, "V001", ["브레이크패드", "브레이크 패드", "전륜 패드", "앞 패드"], "A"),
    ("BP-1002", "브레이크패드 후륜", "제동", "세단 공용", "SET", 34000, 200, "V001", ["후륜 패드", "뒤 패드"], "A"),
    ("BD-1003", "브레이크디스크", "제동", "280mm", "EA", 62000, 80, "V006", ["브레이크디스크", "디스크", "로터"], "C"),
    ("BF-1004", "브레이크액 DOT4", "제동", "1L", "EA", 12000, 150, "V006", ["브레이크액", "브레이크 오일"], "E"),
    ("BS-1005", "브레이크슈", "제동", "소형 SUV", "SET", 41000, 60, "V006", ["브레이크슈", "라이닝"], "A"),
    ("OF-2001", "오일필터", "필터", "가솔린 공용", "EA", 6500, 500, "V002", ["오일필터", "오일 필터"], "B"),
    ("AF-2002", "에어필터", "필터", "중형 세단", "EA", 9800, 400, "V002", ["에어필터", "에어 필터", "공기필터"], "B"),
    ("CF-2003", "에어컨필터", "필터", "활성탄", "EA", 11000, 400, "V002", ["에어컨필터", "에어컨 필터", "캐빈필터", "항균필터"], "B"),
    ("FF-2004", "연료필터", "필터", "디젤", "EA", 18500, 150, "V002", ["연료필터", "연료 필터"], "B"),
    ("BT-3001", "배터리 60Ah", "전장", "DIN60L", "EA", 98000, 60, "V009", ["배터리", "밧데리", "60Ah"], "C"),
    ("BT-3002", "배터리 80Ah", "전장", "DIN80L", "EA", 126000, 40, "V009", ["80Ah 배터리", "대용량 배터리"], "C"),
    ("SP-3003", "점화플러그", "전장", "이리듐", "EA", 14500, 800, "V003", ["점화플러그", "플러그", "스파크플러그"], "B"),
    ("IC-3004", "점화코일", "전장", "가솔린 2.0", "EA", 52000, 120, "V003", ["점화코일", "코일"], "B"),
    ("AL-3005", "알터네이터", "전장", "120A", "EA", 238000, 20, "V003", ["알터네이터", "발전기"], "C"),
    ("SM-3006", "스타트모터", "전장", "1.4kW", "EA", 196000, 20, "V003", ["스타트모터", "시동모터", "스타터"], "C"),
    ("HL-4001", "전조등 전구 H7", "조명", "55W", "EA", 8500, 300, "V008", ["전조등", "전조등 전구", "헤드램프 전구", "H7"], "B"),
    ("HL-4002", "LED 전조등", "조명", "H7 LED", "SET", 64000, 80, "V008", ["LED 전조등", "LED 헤드램프"], "B"),
    ("TL-4003", "후미등 전구", "조명", "P21/5W", "EA", 2500, 500, "V008", ["후미등", "미등 전구", "브레이크등"], "B"),
    ("FL-4004", "안개등 전구", "조명", "H11", "EA", 9500, 150, "V008", ["안개등"], "B"),
    ("TB-5001", "타이밍벨트", "엔진", "2.0 가솔린", "EA", 46000, 80, "V007", ["타이밍벨트", "타이밍 벨트"], "A"),
    ("SB-5002", "구동벨트", "엔진", "6PK", "EA", 23000, 150, "V007", ["구동벨트", "팬벨트", "겉벨트"], "A"),
    ("WP-5003", "워터펌프", "엔진", "2.0 가솔린", "EA", 87000, 40, "V005", ["워터펌프", "물펌프"], "A"),
    ("EM-5004", "엔진마운트", "엔진", "중형 세단", "EA", 72000, 50, "V005", ["엔진마운트", "미미"], "C"),
    ("GK-5005", "헤드가스켓", "엔진", "2.0 가솔린", "EA", 33000, 60, "V005", ["헤드가스켓", "가스켓"], "A"),
    ("TS-5006", "써모스탯", "냉각", "82도", "EA", 27000, 80, "V014", ["써모스탯", "서모스탯", "온도조절기"], "A"),
    ("RD-6001", "라디에이터", "냉각", "중형 세단", "EA", 168000, 20, "V014", ["라디에이터"], "C"),
    ("CL-6002", "냉각수 4L", "냉각", "부동액 50%", "EA", 15000, 200, "V014", ["냉각수", "부동액"], "E"),
    ("RH-6003", "라디에이터 호스", "냉각", "상부", "EA", 19000, 100, "V014", ["라디에이터 호스", "냉각수 호스"], "A"),
    ("CF-6004", "냉각팬 모터", "냉각", "12V", "EA", 112000, 20, "V014", ["냉각팬", "팬모터"], "C"),
    ("EO-7001", "엔진오일 5W30", "오일·케미컬", "4L", "EA", 42000, 300, "V011", ["엔진오일", "엔진 오일", "5W30"], "E"),
    ("EO-7002", "엔진오일 0W20", "오일·케미컬", "4L", "EA", 48000, 200, "V011", ["0W20", "저점도 오일"], "E"),
    ("AT-7003", "미션오일", "오일·케미컬", "ATF 1L", "EA", 13000, 200, "V011", ["미션오일", "ATF", "변속기 오일"], "E"),
    ("WF-7004", "워셔액", "오일·케미컬", "2L", "EA", 3500, 600, "V012", ["워셔액"], "E"),
    ("PS-7005", "파워스티어링 오일", "오일·케미컬", "1L", "EA", 9000, 100, "V012", ["파워오일", "스티어링 오일"], "E"),
    ("GR-7006", "그리스", "오일·케미컬", "400g", "EA", 7000, 120, "V012", ["그리스"], "E"),
    ("WB-8001", "와이퍼 블레이드 600mm", "소모품", "운전석", "EA", 16000, 200, "V013", ["와이퍼", "와이퍼 블레이드", "와이퍼블레이드"], "A"),
    ("WB-8002", "와이퍼 블레이드 400mm", "소모품", "조수석", "EA", 13000, 200, "V013", ["조수석 와이퍼", "400 와이퍼"], "A"),
    ("RW-8003", "리어 와이퍼", "소모품", "300mm", "EA", 11000, 80, "V013", ["리어 와이퍼", "뒷 와이퍼"], "A"),
    ("FS-8004", "퓨즈 세트", "소모품", "미니 120pcs", "SET", 8000, 150, "V015", ["퓨즈"], "B"),
    ("CB-8005", "케이블타이", "소모품", "200mm 100ea", "PK", 3000, 300, "V015", ["케이블타이", "타이"], "B"),
    ("TR-9001", "타이어 205/55R16", "타이어·휠", "사계절", "EA", 89000, 120, "V010", ["타이어", "205/55R16", "16인치 타이어"], "D"),
    ("TR-9002", "타이어 225/45R18", "타이어·휠", "사계절", "EA", 132000, 80, "V010", ["225/45R18", "18인치 타이어"], "D"),
    ("TR-9003", "윈터타이어 205/55R16", "타이어·휠", "스노우", "EA", 104000, 100, "V010", ["윈터타이어", "스노우타이어", "겨울 타이어"], "D"),
    ("TV-9004", "타이어 공기밸브", "타이어·휠", "TR414", "EA", 900, 500, "V010", ["공기밸브", "밸브"], "D"),
    ("WN-9005", "휠너트", "타이어·휠", "M12", "EA", 1200, 400, "V010", ["휠너트", "너트"], "D"),
    ("SA-5007", "쇼크업소버 전륜", "엔진", "중형 세단", "EA", 94000, 40, "V005", ["쇼바", "쇼크업소버", "댐퍼"], "C"),
    ("CV-5008", "등속조인트", "엔진", "중형 세단", "EA", 118000, 30, "V005", ["등속조인트", "드라이브샤프트"], "C"),
    ("BJ-5009", "볼조인트", "엔진", "하부", "EA", 26000, 60, "V005", ["볼조인트"], "A"),
]
items = []
for it in items_raw:
    code, name, cat, spec, unit, price, safe, ven, al, wh = it
    items.append({"code": code, "name": name, "category": cat, "spec": spec, "unit": unit, "price": price,
                  "safetyStock": safe, "vendor": ven, "aliases": al, "warehouse": wh, "useYn": "Y"})
item_by = {i["code"]: i for i in items}

# 로케이션
locations = []
for wh, cen in wh_center.items():
    for rack in range(1, 7):
        for lv in range(1, 5):
            locations.append({"code": "%s-%02d-%02d" % (wh, rack, lv), "center": cen, "warehouse": wh,
                              "rack": rack, "level": lv, "type": {"A": "랙", "B": "선반", "C": "중량랙", "D": "랙", "E": "방폭 선반"}[wh],
                              "capacity": {"A": 600, "B": 1500, "C": 120, "D": 400, "E": 800}[wh], "useYn": "Y"})
loc_by_wh = {}
for l in locations:
    loc_by_wh.setdefault(l["warehouse"], []).append(l["code"])

# 재고: 품목별 기본 창고 1~2개 로케이션 + 일부 이천 센터
inventory = []
low_targets = {"BP-1001", "OF-2001", "WB-8001", "BT-3001", "CL-6002", "TR-9003", "SP-3003", "AF-2002", "RD-6001"}
for it in items:
    wh = it["warehouse"]
    n_loc = random.choice([1, 2, 2])
    locs = random.sample(loc_by_wh[wh], n_loc)
    total_target = int(it["safetyStock"] * (random.uniform(0.3, 0.8) if it["code"] in low_targets else random.uniform(1.2, 3.2)))
    parts = [total_target] if n_loc == 1 else [int(total_target * 0.6), total_target - int(total_target * 0.6)]
    for loc, q in zip(locs, parts):
        alloc = int(q * random.choice([0, 0, 0.05, 0.1, 0.15]))
        inventory.append({"center": wh_center[wh], "warehouse": wh, "location": loc, "item": it["code"],
                          "qty": q, "allocated": alloc, "lot": "L" + (BASE - timedelta(days=random.randint(3, 90))).strftime("%y%m%d") + "-%02d" % random.randint(1, 20),
                          "inDate": d(-random.randint(3, 90))})
    if wh in "ABC" and random.random() < 0.25:
        dwh = "D" if wh != "E" else "E"
        q = int(it["safetyStock"] * random.uniform(0.3, 1.0))
        inventory.append({"center": "IC2", "warehouse": dwh, "location": random.choice(loc_by_wh[dwh]), "item": it["code"],
                          "qty": q, "allocated": 0, "lot": "L" + (BASE - timedelta(days=random.randint(5, 60))).strftime("%y%m%d") + "-%02d" % random.randint(1, 20),
                          "inDate": d(-random.randint(5, 60))})

# 입고
inbound = []
seq = {}
def nextno(prefix, day):
    k = prefix + day
    seq[k] = seq.get(k, 0) + 1
    return "%s%s%04d" % (prefix, day.replace("-", "")[2:], seq[k])

for off in range(-120, 8):
    day = d(off)
    n = random.randint(3, 8) if off != 0 else 9
    if (BASE + timedelta(days=off)).weekday() == 6:
        n = random.randint(0, 2)
    for _ in range(n):
        it = random.choice(items)
        ven = it["vendor"]
        plan = max(10, int(it["safetyStock"] * random.uniform(0.3, 1.2) / 10) * 10)
        wh = it["warehouse"]
        rec = {"inboundNo": nextno("IN", day), "poNo": "PO" + day.replace("-", "")[2:] + "-%03d" % random.randint(1, 300),
               "center": wh_center[wh], "warehouse": wh, "vendor": ven, "item": it["code"], "planQty": plan, "receivedQty": 0,
               "planDate": day, "receivedDate": None, "status": "예정", "location": None, "inspector": None, "remark": ""}
        if off < 0:
            r = random.random()
            if r < 0.88:
                rec["status"] = "입고완료"; rec["receivedQty"] = plan
            else:
                rec["status"] = "부분입고"; rec["receivedQty"] = int(plan * random.uniform(0.5, 0.9)); rec["remark"] = random.choice(["공급처 결품", "파손분 반품", "잔량 차주 입고"])
            rec["receivedDate"] = day
            rec["location"] = random.choice(loc_by_wh[wh]); rec["inspector"] = random.choice(["leesy", "kimms", "yoonjw"])
        elif off == 0:
            rec["status"] = random.choice(["예정", "예정", "검수중", "입고완료"])
            if rec["status"] == "입고완료":
                rec["receivedQty"] = plan; rec["receivedDate"] = day; rec["location"] = random.choice(loc_by_wh[wh]); rec["inspector"] = "leesy"
            elif rec["status"] == "검수중":
                rec["inspector"] = "leesy"
        inbound.append(rec)
# 기준일 입고 예정 중 대성부품 건 보장
for r in inbound:
    if r["planDate"] == d(0) and r["status"] == "예정":
        r["vendor"] = "V001"; r["item"] = "BP-1001"; r["warehouse"] = "A"; r["center"] = "PT1"; break

# 출고
outbound = []
for off in range(-120, 4):
    day = d(off)
    wd = (BASE + timedelta(days=off)).weekday()
    n = random.randint(6, 11) if wd < 5 else random.randint(1, 3)
    if wd == 6: n = 0
    if off == 0: n = 10
    for _ in range(n):
        it = random.choice(items)
        cu = random.choice(customers)
        qty = max(1, int(it["safetyStock"] * random.uniform(0.03, 0.25)))
        car = "T01" if cu["area"] == "수도권" and random.random() < 0.6 else random.choice(["T02", "T03", "T04", "T05"])
        if car == "T04" and cu["area"] not in ("수도권", "충청"):
            car = "T02"
        rec = {"outboundNo": nextno("OB", day), "orderNo": "SO" + day.replace("-", "")[2:] + "-%03d" % random.randint(1, 500),
               "center": wh_center[it["warehouse"]], "warehouse": it["warehouse"], "customer": cu["code"], "item": it["code"],
               "qty": qty, "shipDate": day, "status": "지시", "carrier": car, "waybillNo": None, "picker": None, "remark": ""}
        if off < 0:
            rec["status"] = "출고완료" if random.random() < 0.96 else "취소"
            if rec["status"] == "취소": rec["remark"] = random.choice(["고객 주문 취소", "중복 주문"])
        elif off == 0:
            rec["status"] = random.choice(["지시", "피킹중", "피킹중", "검수완료", "출고완료", "출고완료"])
        if rec["status"] in ("피킹중", "검수완료", "출고완료"):
            rec["picker"] = random.choice(["choiyj", "kimms"])
        outbound.append(rec)

# 배송
hubs = {"수도권": ["평택 허브", "군포 허브", "이천 터미널"], "충청": ["대전 허브", "청주 터미널"], "강원": ["원주 터미널"], "경상": ["대구 허브", "부산 터미널"], "전라": ["광주 허브"]}
cust_by = {c["code"]: c for c in customers}
car_by = {c["code"]: c for c in carriers}
shipments = []
wb_seq = 0
for ob in outbound:
    if ob["status"] != "출고완료":
        continue
    wb_seq += 1
    cu = cust_by[ob["customer"]]
    car = car_by[ob["carrier"]]
    wb = car["waybillPrefix"] + "%03d-%04d" % (random.randint(100, 999), 1000 + wb_seq)
    ob["waybillNo"] = wb
    ship = date.fromisoformat(ob["shipDate"])
    lead = {"수도권": 1, "충청": 1, "강원": 2, "경상": 2, "전라": 2}[cu["area"]]
    eta = ship + timedelta(days=lead)
    hub = random.choice(hubs[cu["area"]])
    ev = [{"at": ob["shipDate"] + " 17:%02d" % random.randint(0, 59), "where": "평택 1센터" if ob["center"] == "PT1" else "이천 2센터", "what": "집하"}]
    days_since = (BASE - ship).days
    status = "배송완료"; delivered = None; cur = cu["region"] + " 배송지"
    if days_since >= lead + 1:
        # 과거 배송 중 일부는 예정일보다 하루 늦게 도착 (난수를 쓰지 않는 규칙으로 정해 기존 데이터 순서를 유지)
        late = wb_seq % 11 == 0 and days_since >= lead + 2
        arrive = eta + timedelta(days=1) if late else eta
        delivered = arrive.isoformat()
        ev.append({"at": (ship + timedelta(days=1)).isoformat() + " 03:%02d" % random.randint(0, 59), "where": hub, "what": "간선 하차"})
        if late:
            ev.append({"at": eta.isoformat() + " 18:00", "where": hub, "what": "지연 발생 · 물량 폭주로 터미널 적체"})
        ev.append({"at": arrive.isoformat() + " %02d:%02d" % (random.randint(10, 17), random.randint(0, 59)), "where": cu["region"], "what": "배송완료"})
    else:
        ev.append({"at": (ship + timedelta(days=1)).isoformat() + " 03:%02d" % random.randint(0, 59) if days_since >= 1 else ob["shipDate"] + " 21:%02d" % random.randint(0, 59), "where": hub, "what": "간선 하차" if days_since >= 1 else "간선 상차"})
        status = "배송중" if days_since >= 1 else "간선이동"
        cur = hub
        if days_since >= 1:
            ev.append({"at": BASE.isoformat() + " 07:%02d" % random.randint(0, 59), "where": cu["region"] + " 영업소", "what": "배송 출발"})
            cur = cu["region"] + " 영업소"
    shipments.append({"waybillNo": wb, "outboundNo": ob["outboundNo"], "carrier": ob["carrier"], "customer": ob["customer"],
                      "region": cu["region"], "shipDate": ob["shipDate"], "eta": eta.isoformat(), "deliveredDate": delivered,
                      "status": status, "current": cur, "boxes": random.randint(1, 6), "events": ev})
# 지연 배송 만들기: 최근 출고 중 6건
recent = [s for s in shipments if s["shipDate"] >= d(-5) and s["shipDate"] <= d(-2)]
for s in random.sample(recent, 6):
    s["status"] = "지연"; s["deliveredDate"] = None
    s["events"] = s["events"][:2]
    s["current"] = s["events"][-1]["where"]
    s["delayReason"] = random.choice(["간선 차량 고장", "수신처 부재", "물량 폭주로 터미널 적체", "주소 불명확 확인 중", "기상 악화로 운행 지연"])
    s["events"].append({"at": d(-1) + " 18:%02d" % random.randint(0, 59), "where": s["current"], "what": "지연 발생 · " + s["delayReason"]})

# 시연용 운송장 번호 하나를 고정
demo = next(x for x in shipments if x["status"] == "배송중")
for o in outbound:
    if o["waybillNo"] == demo["waybillNo"]:
        o["waybillNo"] = "1234-5678"
demo["waybillNo"] = "1234-5678"

# 수불 이력
txns = []
for r in inbound:
    if r["receivedQty"] > 0:
        txns.append({"date": r["receivedDate"], "type": "입고", "item": r["item"], "warehouse": r["warehouse"], "location": r["location"],
                     "qty": r["receivedQty"], "refNo": r["inboundNo"], "user": r["inspector"]})
for o in outbound:
    if o["status"] == "출고완료":
        inv = [x for x in inventory if x["item"] == o["item"]]
        loc = inv[0]["location"] if inv else None
        txns.append({"date": o["shipDate"], "type": "출고", "item": o["item"], "warehouse": o["warehouse"], "location": loc,
                     "qty": -o["qty"], "refNo": o["outboundNo"], "user": o["picker"]})
for _ in range(18):
    x = random.choice(inventory)
    dd = d(-random.randint(1, 30))
    if random.random() < 0.5:
        to = random.choice(loc_by_wh[x["warehouse"]])
        q = max(1, x["qty"] // 5)
        txns.append({"date": dd, "type": "이동", "item": x["item"], "warehouse": x["warehouse"], "location": x["location"] + " → " + to, "qty": q, "refNo": "MV" + dd.replace("-", "")[2:] + "-%02d" % random.randint(1, 30), "user": "parkjh"})
    else:
        q = random.choice([-3, -2, -1, 1, 2, 5])
        txns.append({"date": dd, "type": "조정", "item": x["item"], "warehouse": x["warehouse"], "location": x["location"], "qty": q, "refNo": "AJ" + dd.replace("-", "")[2:] + "-%02d" % random.randint(1, 30), "user": "parkjh", "remark": "정기 재고실사 차이"})
txns.sort(key=lambda t: (t["date"], t["refNo"]), reverse=True)

notices = [
    {"id": 7, "date": d(0), "title": "WMS 3.0 업데이트 — 데이터 질의 에이전트 추가", "writer": "kimms", "important": True,
     "body": "명령창에 '최근 3개월 동안 입고가 가장 많았던 날은?'처럼 데이터 질문을 입력하면 에이전트가 조건을 정리해 집계하고 근거와 함께 답한다. '그날 공급처별 입고 수량'처럼 앞 질문을 이어받는 질문도 처리한다. LLM 에이전트는 명령창 오른쪽 '켜기'로 사용하며 WebGPU를 지원하는 Chrome이 필요하다."},
    {"id": 6, "date": d(0), "title": "동절기 케미컬 창고(E) 온도 관리 기준 강화", "writer": "handy", "important": True,
     "body": "12월 1일부터 E창고 실내 온도를 5℃ 이상으로 유지한다. 워셔액·냉각수 입고 시 동결 여부를 검수 항목에 추가한다."},
    {"id": 5, "date": d(-2), "title": "윈터타이어 성수기 출고 운영 안내", "writer": "kimms", "important": True,
     "body": "11월 넷째 주부터 윈터타이어 출고량이 평시 대비 3배로 증가한다. D창고 피킹 인원을 2명 추가 배치한다."},
    {"id": 4, "date": d(-5), "title": "WMS 2.4.1 업데이트 — 자연어 명령 기능 추가", "writer": "kimms", "important": False,
     "body": "화면 상단 명령창에 업무를 문장으로 입력하면 해당 화면이 조회조건이 적용된 상태로 열린다. 등록·확정처럼 데이터를 바꾸는 명령은 확인 후 실행된다."},
    {"id": 3, "date": d(-9), "title": "한길로지스 간선 운행 시간 변경", "writer": "jeonghn", "important": False,
     "body": "평택 1센터 출발 간선 차량이 17시에서 18시로 변경된다. 당일 출고 마감은 16시 30분으로 유지한다."},
    {"id": 2, "date": d(-15), "title": "정기 재고실사 결과 공유", "writer": "parkjh", "important": False,
     "body": "11월 정기 실사에서 조정 18건이 발생했다. 소형부품 선반(B창고) 로케이션 라벨을 전면 교체한다."},
    {"id": 1, "date": d(-24), "title": "신규 납품처 등록 절차 안내", "writer": "handy", "important": False,
     "body": "신규 납품처는 기준정보 > 거래처 관리에서 등록 요청 후 센터장 승인을 거쳐 사용한다."}
]

save("company.json", company)
save("centers.json", centers)
save("users.json", users)
save("items.json", items)
save("vendors.json", vendors_json)
save("customers.json", customers)
save("carriers.json", carriers)
save("locations.json", locations)
save("inventory.json", inventory)
save("inbound.json", inbound)
save("outbound.json", outbound)
save("shipments.json", shipments)
save("transactions.json", txns)
save("notices.json", notices)

low = {}
for x in inventory:
    low[x["item"]] = low.get(x["item"], 0) + x["qty"]
print("items", len(items), "locations", len(locations), "inventory", len(inventory), "inbound", len(inbound),
      "outbound", len(outbound), "shipments", len(shipments), "txns", len(txns))
print("below safety", sum(1 for c, q in low.items() if q < item_by[c]["safetyStock"]))
print("today inbound", sum(1 for r in inbound if r["planDate"] == d(0)), "today outbound", sum(1 for r in outbound if r["shipDate"] == d(0)),
      "delayed", sum(1 for s in shipments if s["status"] == "지연"))
