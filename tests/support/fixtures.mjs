// Deterministic fixture data. Numbers chosen so the expected KPIs are easy to compute by hand.
export const USER_ID='00000000-0000-4000-8000-000000000001';
export const profile=(role)=>({id:USER_ID,full_name:'Test User',role,initials:'TU',color:'#C9A84C',is_active:true,email:'test@example.com'});
export const projects=[
  // P1: CPI 0.80, SPI 0.889
  {id:'p1',project_no:'SP360-SEC-001',name:'Alpha',client:'C1',department:'Security',contract_value:1000000,bac:1000000,ac:500000,ev:400000,pv:450000,pct:40,cpi:0.8,spi:0.889,status:'execution',priority:'high',baseline_status:'approved'},
  // P2: AC = 0 -> CPI cannot be calculated (N/A), not 1.00
  {id:'p2',project_no:'SP360-AV-002',name:'Bravo',client:'C2',department:'AV/Broadcast',contract_value:500000,bac:500000,ac:0,ev:100000,pv:120000,pct:20,cpi:1,spi:0.833,status:'execution',priority:'medium',baseline_status:'approved'},
  // P3: planning, no baseline yet
  {id:'p3',project_no:'SP360-IT-003',name:'Charlie',client:'C3',department:'IT',contract_value:300000,bac:300000,ac:0,ev:0,pv:0,pct:0,cpi:1,spi:null,status:'planning',priority:'low',baseline_status:null},
  // P4: late-stage project whose PV legitimately equals BAC (planned finish passed)
  {id:'p4',project_no:'SP360-PW-004',name:'Delta',client:'C4',department:'Power',contract_value:200000,bac:200000,ac:140000,ev:150000,pv:200000,pct:75,cpi:1.071,spi:0.75,status:'execution',priority:'high',baseline_status:'approved'},
  {id:'p5',project_no:'SP360-CV-005',name:'Echo',client:'C5',department:'Civil',contract_value:150000,bac:150000,ac:150000,ev:150000,pv:150000,pct:100,cpi:1,spi:1,status:'completed',priority:'low',baseline_status:'approved'}
];
export const tables={
  projects,
  invoices:[{id:'i1',invoice_type:'client',net_amount:100000,status:'paid',due_date:'2026-11-01'},{id:'i2',invoice_type:'supplier',net_amount:40000,status:'paid',due_date:'2026-11-05'},{id:'i3',invoice_type:'client',net_amount:60000,status:'submitted',due_date:'2026-12-30'}],
  workflow_items:[],ncrs:[],project_evm_snapshots:[],
  crm_opportunities:[{id:'o1',stage:'proposal',estimated_value:200000,probability:50},{id:'o2',stage:'won',estimated_value:100000,probability:100}],
  crm_quotations:[{id:'q1',status:'won',value:100000},{id:'q2',status:'sent',value:50000}],
  crm_leads:[{id:'l1',status:'new'}],crm_customers:[{id:'c1',status:'active'}],
  project_baselines:[{project_id:'p1'},{project_id:'p2'},{project_id:'p4'},{project_id:'p5'}],
  sp360_config:[]
};
