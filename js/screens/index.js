import { dashboard } from './dashboard.js';
import { inboundPlan, inboundReg, inboundResult } from './inbound.js';
import { stockList, stockLow, stockMove, stockHistory } from './stock.js';
import { outboundList, outboundReg, outboundPick } from './outbound.js';
import { shipTrack, shipDelay, shipCarrier } from './delivery.js';
import { masterItem, masterPartner, masterLocation, masterCarrier } from './master.js';
import { sysNotice, sysUser, sysHelp } from './system.js';

const all = [dashboard, inboundPlan, inboundReg, inboundResult, stockList, stockLow, stockMove, stockHistory,
  outboundList, outboundReg, outboundPick, shipTrack, shipDelay, shipCarrier,
  masterItem, masterPartner, masterLocation, masterCarrier, sysNotice, sysUser, sysHelp];

export const SCREENS = Object.fromEntries(all.map(s => [s.id, s]));

export const MENU = [
  { id: 'home', label: '물류현황', items: ['dashboard'] },
  { id: 'in', label: '입고관리', items: ['inbound.plan', 'inbound.reg', 'inbound.result'] },
  { id: 'st', label: '재고관리', items: ['stock.list', 'stock.low', 'stock.move', 'stock.history'] },
  { id: 'ob', label: '출고관리', items: ['outbound.list', 'outbound.reg', 'outbound.pick'] },
  { id: 'dl', label: '배송관리', items: ['ship.track', 'ship.delay', 'ship.carrier'] },
  { id: 'md', label: '기준정보', items: ['master.item', 'master.partner', 'master.location', 'master.carrier'] },
  { id: 'sy', label: '시스템', items: ['sys.notice', 'sys.user', 'sys.help'] }
];
