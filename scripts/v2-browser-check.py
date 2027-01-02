"""Browser regression against the compiled V2 build and synthetic, intercepted API responses.
No real backend, account, cash, or attendance data is accessed.
"""
from pathlib import Path
from urllib.parse import urlparse
import json, os, mimetypes
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1] / 'client' / 'dist'
origin = 'http://127.0.0.1:4173'
branch = dict(id='branch_demo', name='Demo showroom')
employee = dict(id='demo-e1', employee_code='DEMO-001', full_name='Example Employee', phone='9800000000', email='example@example.invalid', department='Service', designation='Technician', joining_date='2026-01-01', branch_id=branch['id'], branch_name=branch['name'], status='active', login_linked=0)
user = dict(id='demo-owner', full_name='Example Owner', email='owner@example.invalid')
profile = dict(id='demo-owner-profile', full_name=user['full_name'], role=dict(name='Owner'), role_id='owner', branch_id=branch['id'], employee_id=None, status='active', permissions=['employees','stock','sales','expenses'])
capture = []
errors = []
demo = {'user':user, 'profile':profile}
staffs=[employee.copy()]
state = dict(role='Owner',provisioned=False,roles=['staff_self'])
temp_code='abcdefghijklmnopqrstuvwx'
totals=dict(days=1,complete=1,review=0,raw=2,repeats=0,net_minutes=510,net_days=1,late_minutes=0)
att=dict(today='2026-12-31',manager=True,controls=True,heartbeat=dict(state='online',seen='2026-12-31T03:00:00Z'),rows=[dict(employee='demo-e1',name='Example Employee',code='DEMO-001',pin='2',date='2026-12-31',in_at='2026-12-31T08:00:00',out_at='2026-12-31T17:30:00',status='complete',net_minutes=510,late_minutes=0,repeats=0)],totals=totals,byEmployee=[dict(employee='demo-e1',name='Example Employee',code='DEMO-001',**totals)],byMonth=[dict(month='2026-12',**totals)],unmapped=[],mappings=[dict(pin='2',employee='demo-e1',first_day='2026-12-31')],employees=[employee],pinOptions=[dict(pin='29',suggested=None,observed=True)],rules=[dict(first_day='2026-12-31',start_at='08:00',end_at='17:30',grace=75,break_minutes=60,repeat_seconds=60,weekdays='012345')])
dealer=dict(id='dealer1',company='Example Dealer',location='Demo',email='dealer@example.invalid',active=1,ceiling='10000')
def handler(route):
    req=route.request
    p=urlparse(req.url).path
    if not p.startswith('/api/'):
        rel=p.removeprefix('/v2/').lstrip('/')
        if rel.startswith('assets/'):
            file=root/rel
            return route.fulfill(path=str(file),content_type=mimetypes.guess_type(file)[0] or 'application/octet-stream')
        return route.fulfill(path=str(root/'index.html'),content_type='text/html')
    body=req.post_data_json if req.method in ['POST','PATCH'] else {}
    if req.method in ['POST','PATCH']:capture.append((p,body))
    if p=='/api/auth/login':
        data={**demo,'token':'synthetic-fixture-token'}
    elif p=='/api/auth/me':data=demo
    elif p=='/api/auth/logout':data={'ok':True}
    elif p=='/api/v2/staff-provision':
        issued={'employee':'Example Employee','alias':'example.employee@gmail.com','password':temp_code}
        if req.method=='POST':
            state['provisioned']=True
            data={'issued':[issued]} if body.get('employees') else issued
        else:data={'rows':[{'id':'demo-e1','full_name':'Example Employee','employee_code':'DEMO-001','alias':'example.employee@gmail.com','state':'active_staff' if state['provisioned'] else 'ready'}]}
    elif p=='/api/v2/employee-roles':
        choices=[dict(id='staff_self',name='Staff Self Service'),dict(id='accountant',name='Accountant'),dict(id='sales_exec',name='Sales Executive')]
        if req.method=='POST':
            state['roles']=body['roles']
            data={'ok':True,'roles':state['roles']}
        else:data={'roles':choices,'accounts':[dict(employee='demo-e1',roleIds=state['roles'],roles=[x['name'] for x in choices if x['id'] in state['roles']],canEdit=True,status='active')] if state['provisioned'] else []}
    elif p=='/api/v2/staff-password':data={'ok':True}
    elif p.startswith('/api/v2/staff/'):
        if req.method=='POST':data={'ok':True}
        else:
            data={'profile':employee,'canManage':demo['profile']['role']['name']=='Owner','today':'2026-12-31','attendance':{'rows':att['rows'],'totals':totals,'configured':True,'mapped':True},'salary':{'current':{'effective_month':'2026-12','amount':'42000.00'},'legacy':None,'terms':[{'effective_month':'2026-12','amount':'42000.00'}],'periods':[{'id':'period1','salary_month':'2026-12','due':'42000.00','paid':'10000.00','balance':'32000.00','status':'partial'}],'payments':[{'id':'p1','salary_month':'2026-12','amount':'10000.00','paid_on':'2026-12-31','method':'cash','reference':'DEMO-PAYMENT'}],'year':'2026'}}
    elif p=='/api/v2/summary':data={'metrics':{'stock':[{'status':'available','count':1}],'people':[{'status':'active','count':len(staffs)}],'financePending':1,'reportedToday':'250'},'scope':'all','asOf':'2026-12-31'}
    elif p=='/api/v2/employees' and req.method=='POST':
        item={**employee,**body,'id':'new-demo','branch_name':branch['name'],'login_linked':0};staffs.append(item);data={'id':item['id']}
    elif p=='/api/v2/employees':data={'rows':staffs,'total':len(staffs),'branches':[branch],'page':1,'canEdit':True}
    elif p.startswith('/api/v2/employees/'):
        item=next(s for s in staffs if s['id']==p.rsplit('/',1)[1])
        if req.method=='PATCH':item.update(body);data={'id':item['id']}
        else:data={'employee':item,'canEdit':True,'account':None,'mappings':att['mappings'] if item['id']=='demo-e1' else []}
    elif p=='/api/v2/employee-import-preview':data={'rows':[{'row':1,'code':'DEMO-002','valid':True}],'total':1,'valid':1,'previewOnly':True}
    elif p=='/api/workforce':data=att if body['action']=='att_report' else {'manager':True,'people':[{'id':'u2','name':'Example staff','branch':branch['id'],'role':'staff'}],'plans':[],'work':[],'leaves':[],'me':'demo-owner','today':'2026-12-31'} if body['action']=='list' else {'ok':True}
    elif p=='/api/employee-access':data={'employees':[dict(**employee,linked=False)],'accounts':[dict(id='u2',full_name='Example login',email='employee@example.invalid',role='Staff',branch_id=branch['id'],status='active',employee_id=None)]} if body['action']=='list' else {'ok':True}
    elif p=='/api/v2/stock':data={'branches':[branch,{'id':'central_warehouse','name':'Central warehouse'}],'rows':[dict(id='v1',model='Demo EV',chassis_number='DEMO-VIN-001',color='White',status='available',branch_id='central_warehouse',branch_name='Central warehouse')],'counts':[{'status':'available','count':1}],'total':1,'page':1,'transfers':[],'canDispatch':True,'canReceive':False}
    elif p=='/api/v2/import-suppliers':data={'rows':[{'id':'sup1','company_name':'Example Supplier'}]}
    elif p=='/api/imports':data={'shipments':[]} if body['action']=='list' else {'total':'100','vehicles':[{'chassis':'DEMO-VIN-002','model':'Demo EV','landed':'100'}]}
    elif p=='/api/dealer-admin':data={'dealers':[dealer],'available':[],'units':[],'payments':[],'summary':[],'totals':{'wholesale':'0','retail':'0','due':'0','overdue':'0'},'today':'2026-12-31'}
    elif p=='/api/v2/service':
        job=dict(id='fixture-job',job_number='JOB-0001',customer='Fixture repair customer',phone='0000000',machine_model='Demo EV',vehicle_number_text='DEMO-VIN',technician='Example Employee',status='open',received_on='2026-12-31',branch_id=branch['id'],branch_name=branch['name'],problem_description='Repair',labor_cost='100',parts_cost='0',total_cost='100',warranty_covered=0,warranty_notes=None)
        data={'id':'fixture-job','ok':True} if req.method=='POST' else dict(rows=[job],total=1,page=1,branches=[branch],employees=[employee])
    elif p=='/api/v2/service-job':
        job=dict(id='fixture-job',job_number='JOB-0001',customer='Fixture repair customer',phone='0000000',machine_model='Demo EV',vehicle_number_text='DEMO-VIN',technician='Example Employee',status='open',received_on='2026-12-31',branch_id=branch['id'],branch_name=branch['name'],problem_description='Repair',labor_cost='100',parts_cost='0',total_cost='100',warranty_covered=0,warranty_notes=None)
        data=dict(job=job,stock=[],outside=[],outsideCost='0',available=[dict(id='fixture-part',part_name='Fixture cable',quantity_in_stock=3,selling_price='50')])
    elif p=='/api/v2/fingerprint-enroll':data={'id':'fixture-enrolled','pin':'29'}
    elif p=='/api/v2/collectable':data={'rows':[]}
    elif p=='/api/finance':data={'branches':[branch],'today':'2026-12-31'} if body['action']=='branches' else {'today':'2026-12-31','me':'demo-owner','owner':True,'manager':True,'sales':[],'dues':[],'receipts':[],'expenses':[],'days':[],'requests':[]}
    else:return route.fulfill(status=404,json={'error':'Unexpected fixture call '+p})
    route.fulfill(json=data)
with sync_playwright() as pw:
    exe=os.environ.get('CHROME_BIN')
    browser=pw.chromium.launch(executable_path=exe or None,headless=True,args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':1440,'height':920},accept_downloads=True)
    ctx.route(origin+'/**',handler)
    page=ctx.new_page()
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(origin+'/employees')
    expect(page.get_by_role('heading',name='Welcome back')).to_be_visible()
    expect(page.locator('img.auth-logo')).to_be_visible()
    page.wait_for_function("document.querySelector('img.auth-logo').complete && document.querySelector('img.auth-logo').naturalWidth > 0")
    assert 'brand-mark' in page.locator('link[rel=icon]').get_attribute('href'), 'Canonical brand favicon missing'
    page.get_by_label('Email',exact=True).fill(user['email']);page.get_by_label('Password',exact=True).fill('synthetic-only')
    page.get_by_role('button',name='Sign in',exact=True).click()
    expect(page.get_by_role('heading',name='Employees',exact=True)).to_be_visible()
    page.wait_for_function("document.querySelector('.sidebar-brand img').complete && document.querySelector('.sidebar-brand img').naturalWidth > 0")
    expect(page.get_by_text('Example Employee',exact=True)).to_be_visible()
    page.get_by_role('link',name='Example Employee DEMO-001').click()
    expect(page.get_by_role('heading',name='Example Employee')).to_be_visible()
    page.get_by_role('tab',name='Salary',exact=True).click()
    expect(page.get_by_role('heading',name='Monthly salary statements')).to_be_visible()
    expect(page.get_by_role('heading',name='Record salary paid')).to_be_visible()
    page.get_by_role('tab',name='Attendance').click()
    expect(page.get_by_text('2026-12-31',exact=True)).to_be_visible()
    page.get_by_role('link',name='View attendance report').click()
    expect(page.get_by_role('heading',name='Daily records')).to_be_visible()
    expect(page.get_by_text('8h 30m',exact=True).first).to_be_visible()
    with page.expect_download() as download:page.get_by_role('button',name='Export CSV').click()
    assert download.value.suggested_filename.startswith('attendance-')
    enroll=page.locator('form').filter(has_text='Detected unlinked PIN')
    enroll.locator('select[name=pin]').select_option('29')
    enroll.locator('input[name=name]').fill('Fixture new PIN employee')
    page.once('dialog',lambda d:d.accept())
    enroll.get_by_role('button',name='Create and link employee').click()
    expect(page.get_by_text('Employee created and fingerprint linked',exact=True).first).to_be_visible()
    assert any(p=='/api/v2/fingerprint-enroll' and b.get('pin')=='29' for p,b in capture)
    page.get_by_role('link',name='Employees',exact=True).click()
    page.get_by_role('button',name='+ Add employee',exact=True).click()
    page.get_by_label('Employee code',exact=True).fill('DEMO-002')
    page.locator('select[name=branch_id]').select_option(branch['id'])
    page.get_by_label('Full name',exact=True).fill('New Fixture Staff')
    page.get_by_role('button',name='Save employee').click()
    expect(page.get_by_role('heading',name='New Fixture Staff')).to_be_visible()
    assert any(p=='/api/v2/employees' and b.get('full_name')=='New Fixture Staff' for p,b in capture)
    page.get_by_role('button',name='Edit details').click()
    page.get_by_label('Designation',exact=True).fill('Updated role')
    page.get_by_role('button',name='Save employee').click()
    page.get_by_role('tab',name='Employment').click()
    expect(page.get_by_text('Updated role',exact=True)).to_be_visible()
    for link,heading in [('Work & leave','Tasks and submitted work'),('Importer shipments','New shipment'),('Inventory & transfers','Vehicles'),('Independent dealers','Dealer directory'),('Finance & collections','Internal receipts')]:
        if not page.get_by_role('link',name=link,exact=True).is_visible(): page.get_by_text('Advanced operations',exact=True).click()
        page.get_by_role('link',name=link,exact=True).click()
        expect(page.get_by_role('heading',name=heading,exact=True)).to_be_visible()
    page.goto(origin+'/service')
    expect(page.get_by_role('heading',name='Service center',exact=True)).to_be_visible()
    page.get_by_role('button',name='Open job').click()
    expect(page.get_by_role('heading',name='JOB-0001')).to_be_visible()
    page.locator('select[name=part]').select_option('fixture-part')
    page.locator('details').filter(has_text='Use a stock part').get_by_label('Quantity',exact=True).fill('1')
    page.get_by_role('button',name='Use part',exact=True).click()
    expect(page.get_by_text('Saved successfully',exact=True)).to_be_visible()
    assert any(p=='/api/v2/service' and b.get('action')=='stock_part' for p,b in capture)
    page.get_by_text('Record a part bought outside',exact=True).click()
    page.get_by_label('Part name',exact=True).fill('Outside bearing')
    page.get_by_label('Supplier / shop',exact=True).fill('Fixture shop')
    page.locator('details').filter(has_text='Record a part bought outside').get_by_label('Quantity',exact=True).fill('1')
    page.get_by_label('Total actual purchase amount (NPR)',exact=True).fill('120')
    page.get_by_label('Total customer charge (NPR)',exact=True).fill('150')
    page.get_by_role('button',name='Record outside purchase').click()
    expect(page.get_by_text('Saved successfully',exact=True)).to_be_visible()
    assert any(p=='/api/v2/service' and b.get('action')=='outside_part' and b.get('purchase')=='120' for p,b in capture)
    page.goto(origin+'/employees/demo-e1')
    expect(page.get_by_role('heading',name='Example Employee')).to_be_visible()
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), 'Horizontal page overflow'
    page.get_by_role('button',name='More',exact=True).click()
    page.get_by_role('dialog',name='More pages').get_by_role('link',name='Employees',exact=True).click()
    expect(page.get_by_role('heading',name='Employees',exact=True)).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), 'Mobile directory overflow'
    page.screenshot(path=str(root.parent.parent/'v2-mobile-check.png'))
    page.goto(origin+'/service')
    expect(page.get_by_role('heading',name='Service center',exact=True)).to_be_visible()
    page.get_by_role('button',name='Open job').click()
    expect(page.get_by_role('heading',name='JOB-0001')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), 'Mobile service job overflow'
    page.set_viewport_size({'width':1440,'height':920})
    page.screenshot(path=str(root.parent.parent/'v2-desktop-check.png'))
    # Admin uses the same restricted onboarding component, including one-row issuance.
    demo['profile']={**profile,'role':{'name':'Admin'},'role_id':'admin','permissions':[]}
    adminctx=browser.new_context(viewport={'width':390,'height':844})
    adminctx.route(origin+'/**',handler)
    adminctx.add_init_script("sessionStorage.setItem('ag_v2_session','synthetic-fixture-token')")
    adminpage=adminctx.new_page();adminpage.on('pageerror',lambda e:errors.append(str(e)));adminpage.on('dialog',lambda d:d.accept())
    adminpage.goto(origin+'/employees/demo-e1')
    expect(adminpage.locator('img.topbar-brand-mark')).to_be_visible()
    adminpage.wait_for_function("document.querySelector('img.topbar-brand-mark').naturalWidth > 0")
    adminpage.get_by_role('tab',name='Access',exact=True).click()
    expect(adminpage.get_by_role('heading',name='Employee logins & passwords')).to_be_visible()
    adminpage.get_by_role('button',name='Create login',exact=True).click()
    expect(adminpage.get_by_label('Assigned password for Example Employee')).to_have_value(temp_code)
    expect(adminpage.get_by_role('button',name='Reset password')).to_be_visible()
    assert adminpage.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), 'Admin mobile provisioning overflow'
    adminpage.get_by_role('button',name='Hide passwords').click()
    expect(adminpage.get_by_label('Assigned password for Example Employee')).to_have_count(0)
    adminpage.get_by_role('button',name='Reset password').click()
    expect(adminpage.get_by_label('Assigned password for Example Employee')).to_have_value(temp_code)
    assert sum(p=='/api/v2/staff-provision' and b.get('employee')=='demo-e1' for p,b in capture)==2
    adminpage.get_by_role('button',name='Hide passwords').click()
    adminpage.goto(origin+'/employees?tab=access')
    adminpage.get_by_role('checkbox',name='Select Example Employee for password reset').check()
    adminpage.get_by_role('button',name='Reset 1 selected passwords').click()
    expect(adminpage.get_by_label('Assigned password for Example Employee')).to_have_value(temp_code)
    assert any(p=='/api/v2/staff-provision' and b.get('employees')==['demo-e1'] and b.get('reset') for p,b in capture)
    adminpage.get_by_role('button',name='Hide passwords').click()
    adminpage.get_by_role('button',name='Edit roles').click()
    adminpage.get_by_role('checkbox',name='Accountant').check()
    adminpage.get_by_role('checkbox',name='Sales Executive').check()
    expect(adminpage.get_by_role('checkbox',name='Staff Self Service')).not_to_be_checked()
    adminpage.get_by_role('button',name='Save roles').click()
    expect(adminpage.get_by_text('Accountant',exact=True)).to_be_visible()
    assert any(p=='/api/v2/employee-roles' and set(b['roles'])=={'accountant','sales_exec'} for p,b in capture)
    adminpage.goto(origin+'/team-access')
    expect(adminpage.get_by_role('tab',name='Access control')).to_have_attribute('aria-selected','true')
    expect(adminpage.get_by_text('Link existing account',exact=True)).to_have_count(0)
    assert adminpage.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), 'Unified mobile access overflow'
    adminctx.close()
    # A new scoped staff session cannot navigate to owner-only dealer views.
    demo['profile']={**profile,'role':{'name':'Staff Self Service'},'role_id':'staff_self','employee_id':'demo-e1','permissions':[]}
    scoped=browser.new_context()
    scoped.route(origin+'/**',handler)
    scoped.add_init_script("sessionStorage.setItem('ag_v2_session','synthetic-fixture-token')")
    staffpage=scoped.new_page();staffpage.goto(origin+'/dealers')
    expect(staffpage.get_by_role('heading',name='You do not have access to this page.')).to_be_visible()
    staffpage.goto(origin+'/')
    expect(staffpage.get_by_role('heading',name='My staff profile')).to_be_visible()
    expect(staffpage.get_by_role('heading',name='Example Employee')).to_be_visible()
    expect(staffpage.get_by_role('link',name='Employees',exact=True)).to_have_count(0)
    staffpage.get_by_role('tab',name='Check-in & out').click()
    expect(staffpage.get_by_text('08:00:00',exact=True)).to_be_visible()
    expect(staffpage.get_by_text('17:30:00',exact=True)).to_be_visible()
    staffpage.get_by_role('tab',name='Salary',exact=True).click()
    expect(staffpage.get_by_role('heading',name='Monthly salary statements')).to_be_visible()
    expect(staffpage.get_by_role('heading',name='Record salary paid')).to_have_count(0)
    staffpage.get_by_role('tab',name='Payment history').click()
    expect(staffpage.get_by_text('DEMO-PAYMENT',exact=True)).to_be_visible()
    staffpage.set_viewport_size({'width':390,'height':844})
    assert staffpage.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), 'Staff portal overflow'
    staffpage.screenshot(path=str(root.parent.parent/'v2-staff-mobile-check.png'))
    staffpage.goto(origin+'/employees/demo-e2')
    expect(staffpage.get_by_role('heading',name='You do not have access to this page.')).to_be_visible()
    first=browser.new_context()
    first.route(origin+'/**',handler)
    setup=first.new_page();setup.goto(origin+'/login')
    setup.get_by_label('Email',exact=True).fill('example.employee@gmail.com')
    setup.get_by_label('Password',exact=True).fill(temp_code)
    setup.get_by_role('button',name='Sign in',exact=True).click()
    expect(setup.get_by_role('heading',name='My staff profile')).to_be_visible()
    expect(setup.get_by_role('button',name='First-time staff setup')).to_have_count(0)
    setup.get_by_role('button',name='Change password').click()
    setup.get_by_label('Current password',exact=True).fill(temp_code)
    setup.get_by_label('New password (8+ characters)',exact=True).fill('T3st-A9!')
    setup.get_by_label('Confirm password',exact=True).fill('T3st-A9!')
    setup.get_by_role('button',name='Save new password',exact=True).click()
    expect(setup.get_by_role('heading',name='Welcome back')).to_be_visible()
    assert any(p=='/api/v2/staff-password' for p,b in capture)
    assert not errors, errors
    browser.close()
print('V2 browser smoke passed: auth, deep link, employee create/edit, profile, attendance CSV, native routes, mobile overflow, owner-only route denial, self-service profile, private attendance and salary, staff route isolation.')
