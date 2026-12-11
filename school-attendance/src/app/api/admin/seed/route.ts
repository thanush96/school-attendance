import { NextResponse } from 'next/server';
import { createServerSupabase, createAdminSupabase } from '@/lib/supabase-server';

const STAFF = [
  { staff_id:'03', title:'Mrs.', full_name:'BABANI SATHEESHKUMAR', username:'babani.s', subjects:['Tamil'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'04', title:'Mrs.', full_name:'YALINI MOHANARUPAN', username:'yalini.m', subjects:['Science'], approved:['G06','G07','G08','G09','G10','G11'] },
  { staff_id:'05', title:'Mrs.', full_name:'SATHANA KAMALRAJ', username:'sathana.k', subjects:['History','Civics'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'06', title:'Mrs.', full_name:'MATHUSHA ANUSAN', username:'mathusha.a', subjects:['DT'], approved:['G06','G07','G08','G09'] },
  { staff_id:'07', title:'Mrs.', full_name:'REJINI PUVIRAJ', username:'rejini.p', subjects:['Home Economics'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'08', title:'Mrs.', full_name:'LAKSHANA SUKANTHAN', username:'lakshana.s', subjects:[], approved:[] },
  { staff_id:'09', title:'Miss', full_name:'N. F. AFRA', username:'afra.n', subjects:['Science'], approved:['G06','G07','G08','G09','G10','G11'] },
  { staff_id:'10', title:'Mr.', full_name:'A. L. A. MURSITH', username:'mursith.a', subjects:['Mathematics'], approved:['G06','G07','G08','G09','G10','G11'] },
  { staff_id:'11', title:'Miss', full_name:'SARANIYA RAJESWARAN', username:'saraniya.r', subjects:['Geography'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'12', title:'Mrs.', full_name:'VARATHALOGINI RATHIKANTHAN', username:'varathalogini.r', subjects:['Dance'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'13', title:'Mrs.', full_name:'T. KEMIJAH (THANANITHARAN)', username:'kemijah.t', subjects:['ICT'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'14', title:'Mrs.', full_name:'THREKA SOVENTHAN', username:'threka.s', subjects:['Agriculture'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'15', title:'Mrs.', full_name:'USHANTHINI KOPINATH', username:'ushanthini.k', subjects:['Political Science'], approved:['G12-ARTS','G13-ARTS'] },
  { staff_id:'16', title:'Mr.', full_name:'S. THEVASUYAN', username:'thevasuyan.s', subjects:['Art'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'17', title:'Mr.', full_name:'M. I. ASEEM AFSAR', username:'aseem.a', subjects:['English'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'18', title:'Mr.', full_name:'PALAN SUTHAKARAN', username:'palan.s', subjects:['Tamil'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'19', title:'Mr.', full_name:'SATHYANATHAN THANANJEYAN', username:'sathyanathan.t', subjects:[], approved:[] },
  { staff_id:'20', title:'Mrs.', full_name:'M. N. F. NAZUHA', username:'nazuha.m', subjects:['English'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'21', title:'Miss', full_name:'I. RAJPRIYA', username:'rajpriya.i', subjects:[], approved:[] },
  { staff_id:'22', title:'Mrs.', full_name:'S. AMHAREERA', username:'amhareera.s', subjects:['Tamil'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'23', title:'Mrs.', full_name:'KIRUKESWARY ARASAREDNAM', username:'kirukeswary.a', subjects:[], approved:[] },
  { staff_id:'24', title:'Mrs.', full_name:'K. THURKATHEVI', username:'thurkathevi.k', subjects:[], approved:[] },
  { staff_id:'25', title:'Mrs.', full_name:'ROHINI SATHEESHKUMAR', username:'rohini.s', subjects:['Health & Physical Education'], approved:['G06','G07','G08','G09','G10','G11'] },
  { staff_id:'26', title:'Mr.', full_name:'MAGESWARAM KANTHEEPAN', username:'mageswaram.k', subjects:['Geography'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'27', title:'Mr.', full_name:'KOKILARAVINDRAN', username:'kokilaravindran.k', subjects:['Religion','Sinhala'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'28', title:'Miss', full_name:'P. RAJIVATHANI (R. KANNAN)', username:'rajivathani.p', subjects:['Drama'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'29', title:'Mrs.', full_name:'P. THAVACHCHELVI', username:'thavachchelvi.p', subjects:['Drama'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'30', title:'Miss', full_name:'P. RATHSALA', username:'rathsala.p', subjects:['English','ICT'], approved:['G06','G07','G08','G09','G10','G11','G12-ARTS','G13-ARTS'] },
  { staff_id:'31', title:'Mrs.', full_name:'S. PRATHEEPVASANTH', username:'pratheepvasanth.s', subjects:[], approved:[] },
  { staff_id:'32', title:'Miss', full_name:'K. THUSHANTHINI', username:'thushanthini.k', subjects:[], approved:[] },
  { staff_id:'37', title:'Mrs.', full_name:'Y. SIVAKUMAR', username:'sivakumar.y', subjects:[], approved:[] },
];

export async function POST() {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!profile || !['admin', 'principal'].includes(profile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const admin = await createAdminSupabase();
  const domain = process.env.NEXT_PUBLIC_SCHOOL_DOMAIN || 'school.local';
  const results: { username: string; success: boolean; error?: string }[] = [];

  for (const s of STAFF) {
    try {
      const email = `${s.username}@${domain}`;

      // Check if already exists
      const { data: existing } = await admin.from('profiles').select('id').eq('staff_id', s.staff_id).single();
      if (existing) {
        // Update existing
        await admin.from('profiles').update({
          title: s.title,
          full_name: s.full_name,
          username: s.username,
          subjects: s.subjects,
          approved_classes: s.approved,
        }).eq('id', existing.id);
        results.push({ username: s.username, success: true, error: 'updated' });
        continue;
      }

      // Create auth user via Admin API (proper way)
      const { data: authUser, error: authError } = await admin.auth.admin.createUser({
        email,
        password: 'School@2026',
        email_confirm: true,
      });

      if (authError) {
        results.push({ username: s.username, success: false, error: authError.message });
        continue;
      }

      // Create profile
      const { error: profileError } = await admin.from('profiles').insert({
        id: authUser.user.id,
        staff_id: s.staff_id,
        title: s.title,
        full_name: s.full_name,
        username: s.username,
        role: 'teacher',
        subjects: s.subjects,
        approved_classes: s.approved,
        phone: '',
        must_change_password: true,
      });

      if (profileError) {
        await admin.auth.admin.deleteUser(authUser.user.id);
        results.push({ username: s.username, success: false, error: profileError.message });
      } else {
        results.push({ username: s.username, success: true });
      }
    } catch (e) {
      results.push({ username: s.username, success: false, error: 'Unexpected error' });
    }
  }

  // Also seed subjects
  const subjects = [
    { name:'Tamil', code:'TAM', grades:[6,7,8,9,10,11,12,13] },
    { name:'English', code:'ENG', grades:[6,7,8,9,10,11,12,13] },
    { name:'Sinhala', code:'SIN', grades:[6,7,8,9,10,11,12,13] },
    { name:'Mathematics', code:'MATH', grades:[6,7,8,9,10,11] },
    { name:'Science', code:'SCI', grades:[6,7,8,9,10,11] },
    { name:'History', code:'HIS', grades:[6,7,8,9,10,11,12,13] },
    { name:'Civics', code:'CIV', grades:[6,7,8,9,10,11] },
    { name:'Geography', code:'GEO', grades:[6,7,8,9,10,11,12,13] },
    { name:'Political Science', code:'POL', grades:[12,13] },
    { name:'ICT', code:'ICT', grades:[6,7,8,9,10,11,12,13] },
    { name:'Home Economics', code:'HEC', grades:[6,7,8,9,10,11,12,13] },
    { name:'Agriculture', code:'AGR', grades:[6,7,8,9,10,11,12,13] },
    { name:'Art', code:'ART', grades:[6,7,8,9,10,11,12,13] },
    { name:'Dance', code:'DAN', grades:[6,7,8,9,10,11,12,13] },
    { name:'Drama', code:'DRA', grades:[6,7,8,9,10,11,12,13] },
    { name:'Religion', code:'REL', grades:[6,7,8,9,10,11,12,13] },
    { name:'Health & Physical Education', code:'HPE', grades:[6,7,8,9,10,11] },
    { name:'DT', code:'DT', grades:[6,7,8,9] },
  ];

  for (const subj of subjects) {
    await admin.from('subjects').upsert({
      name: subj.name,
      code: subj.code,
      section: 'Secondary',
      grades: subj.grades,
    }, { onConflict: 'name' });
  }

  const successCount = results.filter(r => r.success).length;
  return NextResponse.json({ results, total: STAFF.length, success: successCount });
}
