import os
import sys
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN
from pptx.enum.shapes import MSO_SHAPE
from pptx.dml.color import RGBColor

# -----------------------------------------------------------------------------
# Color Palette (Matching Zeroth Review PPT Academic White Theme)
# -----------------------------------------------------------------------------
SLIDE_WIDTH = Inches(13.333)
SLIDE_HEIGHT = Inches(7.500)

COLOR_BG = RGBColor(255, 255, 255)            # Pure White #FFFFFF
COLOR_CARD_BG = RGBColor(248, 250, 252)       # Light Slate tint #F8FAFC
COLOR_CARD_ALT = RGBColor(241, 245, 249)      # Subtle Gray-blue tint #F1F5F9
COLOR_CARD_ACCENT = RGBColor(239, 246, 255)   # Light Blue tint #EFF6FF
COLOR_BORDER = RGBColor(226, 232, 240)        # Subtle Border #E2E8F0
COLOR_BORDER_STRONG = RGBColor(203, 213, 225) # Defined Border #CBD5E1

COLOR_NAVY = RGBColor(22, 35, 63)             # Primary Deep Navy #16233F (Headings)
COLOR_TEXT_DARK = RGBColor(31, 39, 51)        # Primary Dark Text #1F2733 (High contrast)
COLOR_TEXT_MUTED = RGBColor(90, 100, 114)     # Secondary Muted Slate #5A6472
COLOR_WHITE = RGBColor(255, 255, 255)         # Pure White for contrasting elements

COLOR_PRIMARY_BLUE = RGBColor(30, 58, 95)     # Royal Academic Blue #1E3A5F
COLOR_ACCENT_BLUE = RGBColor(29, 78, 216)     # Vibrant Accent Blue #1D4ED8
COLOR_TRACKER = RGBColor(46, 154, 174)        # Teal / Cyan Tracker #2E9AAE (Zeroth Review accent)
COLOR_SUCCESS = RGBColor(16, 185, 129)        # Emerald Green #10B981

FONT_TITLE = "Cambria"
FONT_BODY = "Calibri"

TOTAL_SLIDES = 15

# -----------------------------------------------------------------------------
# Helper Functions
# -----------------------------------------------------------------------------
def set_slide_background(slide):
    background = slide.background
    fill = background.fill
    fill.solid()
    fill.fore_color.rgb = COLOR_BG

def add_header(slide, tracker_text, title_text, subtitle_text=None):
    # Tracker Category Badge Pill (inspired by reference video badges)
    badge_w = max(Inches(2.2), Inches(len(tracker_text) * 0.085 + 0.4))
    pill = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(0.38), badge_w, Inches(0.28))
    pill.fill.solid()
    pill.fill.fore_color.rgb = COLOR_CARD_ACCENT
    pill.line.color.rgb = COLOR_BORDER_STRONG
    pill.line.width = Pt(0.75)
    tf_tr = pill.text_frame
    tf_tr.word_wrap = False
    tf_tr.margin_left = tf_tr.margin_right = Inches(0.12)
    tf_tr.margin_top = tf_tr.margin_bottom = Inches(0.02)
    p_tr = tf_tr.paragraphs[0]
    p_tr.text = tracker_text.upper()
    p_tr.font.size = Pt(9.5)
    p_tr.font.bold = True
    p_tr.font.color.rgb = COLOR_ACCENT_BLUE
    p_tr.font.name = FONT_BODY

    # Main Title
    tb_ti = slide.shapes.add_textbox(Inches(0.8), Inches(0.72), Inches(11.733), Inches(0.52))
    tf_ti = tb_ti.text_frame
    tf_ti.word_wrap = True
    tf_ti.margin_left = tf_ti.margin_top = tf_ti.margin_right = tf_ti.margin_bottom = 0
    p_ti = tf_ti.paragraphs[0]
    p_ti.text = title_text
    p_ti.font.size = Pt(25)
    p_ti.font.bold = True
    p_ti.font.color.rgb = COLOR_NAVY
    p_ti.font.name = FONT_TITLE

    # Optional Subtitle
    if subtitle_text:
        tb_sub = slide.shapes.add_textbox(Inches(0.8), Inches(1.26), Inches(11.733), Inches(0.32))
        tf_sub = tb_sub.text_frame
        tf_sub.word_wrap = True
        tf_sub.margin_left = tf_sub.margin_top = tf_sub.margin_right = tf_sub.margin_bottom = 0
        p_sub = tf_sub.paragraphs[0]
        p_sub.text = subtitle_text
        p_sub.font.size = Pt(11.5)
        p_sub.font.color.rgb = COLOR_TEXT_MUTED
        p_sub.font.name = FONT_BODY

def add_footer(slide, current_slide, total_slides=TOTAL_SLIDES):
    # Subtle separator line
    line = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(7.0), Inches(11.733), Inches(0.015))
    line.fill.solid()
    line.fill.fore_color.rgb = COLOR_BORDER
    line.line.color.rgb = COLOR_BORDER
    line.line.width = Pt(0.5)

    # Footer Text (Left: College & Project, Right: Slide Number)
    tb_l = slide.shapes.add_textbox(Inches(0.8), Inches(7.08), Inches(9.0), Inches(0.3))
    tf_l = tb_l.text_frame
    tf_l.word_wrap = True
    tf_l.margin_left = tf_l.margin_top = tf_l.margin_right = tf_l.margin_bottom = 0
    p_l = tf_l.paragraphs[0]
    p_l.text = "TraceIQ · First Project Review (October 2026)   |   Dept. of CSE&BS, RGMCET (Autonomous)"
    p_l.font.size = Pt(9.5)
    p_l.font.color.rgb = COLOR_TEXT_MUTED
    p_l.font.name = FONT_BODY

    tb_r = slide.shapes.add_textbox(Inches(10.533), Inches(7.08), Inches(2.0), Inches(0.3))
    tf_r = tb_r.text_frame
    tf_r.word_wrap = True
    tf_r.margin_left = tf_r.margin_top = tf_r.margin_right = tf_r.margin_bottom = 0
    p_r = tf_r.paragraphs[0]
    p_r.alignment = PP_ALIGN.RIGHT
    p_r.text = f"{current_slide:02d} / {total_slides:02d}"
    p_r.font.size = Pt(9.5)
    p_r.font.bold = True
    p_r.font.color.rgb = COLOR_TEXT_MUTED
    p_r.font.name = FONT_BODY

def add_card(slide, left, top, width, height, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER):
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, height)
    shape.fill.solid()
    shape.fill.fore_color.rgb = bg_color
    shape.line.color.rgb = border_color
    shape.line.width = Pt(1)
    return shape

# -----------------------------------------------------------------------------
# Main PPTX Builder Function
# -----------------------------------------------------------------------------
def build_presentation(output_path):
    prs = Presentation()
    prs.slide_width = SLIDE_WIDTH
    prs.slide_height = SLIDE_HEIGHT
    blank_layout = prs.slide_layouts[6]

    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    assets_dir = os.path.join(base_dir, "reports", "first-review", "assets")
    reports_dir = os.path.join(base_dir, "reports")

    # =========================================================================
    # SLIDE 1: Title Page (Matching Zeroth Review Title Slide Style)
    # =========================================================================
    s1 = prs.slides.add_slide(blank_layout)
    set_slide_background(s1)

    # College Logos
    rgm_logo = os.path.join(assets_dir, "rgmcet_logo.png")
    dept_logo = os.path.join(assets_dir, "dept_logo.jpg")

    if os.path.exists(rgm_logo):
        s1.shapes.add_picture(rgm_logo, Inches(0.8), Inches(0.45), Inches(1.2), Inches(1.2))
    if os.path.exists(dept_logo):
        s1.shapes.add_picture(dept_logo, Inches(11.333), Inches(0.45), Inches(1.2), Inches(1.2))

    # Top College Header
    tb_col = s1.shapes.add_textbox(Inches(2.2), Inches(0.45), Inches(8.933), Inches(1.2))
    tf_col = tb_col.text_frame
    tf_col.word_wrap = True
    tf_col.margin_left = tf_col.margin_top = tf_col.margin_right = tf_col.margin_bottom = 0

    p_c1 = tf_col.paragraphs[0]
    p_c1.alignment = PP_ALIGN.CENTER
    p_c1.text = "RAJEEV GANDHI MEMORIAL COLLEGE OF ENGINEERING & TECHNOLOGY"
    p_c1.font.size = Pt(15)
    p_c1.font.bold = True
    p_c1.font.color.rgb = COLOR_NAVY
    p_c1.font.name = FONT_TITLE

    p_c2 = tf_col.add_paragraph()
    p_c2.alignment = PP_ALIGN.CENTER
    p_c2.text = "(AUTONOMOUS) — AFFILIATED TO JNTUA, NANDYAL - 518501, A.P., INDIA"
    p_c2.font.size = Pt(10)
    p_c2.font.bold = True
    p_c2.font.color.rgb = COLOR_TEXT_MUTED
    p_c2.font.name = FONT_BODY

    p_c3 = tf_col.add_paragraph()
    p_c3.alignment = PP_ALIGN.CENTER
    p_c3.text = "DEPARTMENT OF COMPUTER SCIENCE & ENGINEERING AND BUSINESS SYSTEMS"
    p_c3.font.size = Pt(11)
    p_c3.font.bold = True
    p_c3.font.color.rgb = COLOR_PRIMARY_BLUE
    p_c3.font.name = FONT_BODY

    # Horizontal Divider
    div = s1.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(1.85), Inches(11.733), Inches(0.015))
    div.fill.solid()
    div.fill.fore_color.rgb = COLOR_BORDER_STRONG
    div.line.color.rgb = COLOR_BORDER_STRONG
    div.line.width = Pt(0.5)

    # Review Stage Tracker Badge Pill
    st_pill_w = Inches(3.6)
    st_pill_x = Inches((13.333 - 3.6) / 2)
    st_pill = s1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, st_pill_x, Inches(2.02), st_pill_w, Inches(0.30))
    st_pill.fill.solid()
    st_pill.fill.fore_color.rgb = COLOR_CARD_ACCENT
    st_pill.line.color.rgb = COLOR_BORDER_STRONG
    st_pill.line.width = Pt(0.75)
    tf_st = st_pill.text_frame
    tf_st.word_wrap = False
    tf_st.margin_left = tf_st.margin_right = Inches(0.12)
    tf_st.margin_top = tf_st.margin_bottom = Inches(0.02)
    p_st = tf_st.paragraphs[0]
    p_st.alignment = PP_ALIGN.CENTER
    p_st.text = "FIRST PROJECT REVIEW — OCTOBER 12–16, 2026"
    p_st.font.size = Pt(9.5)
    p_st.font.bold = True
    p_st.font.color.rgb = COLOR_ACCENT_BLUE
    p_st.font.name = FONT_BODY

    # Main Project Title
    tb_title = s1.shapes.add_textbox(Inches(0.8), Inches(2.4), Inches(11.733), Inches(0.85))
    tf_title = tb_title.text_frame
    tf_title.word_wrap = True
    tf_title.margin_left = tf_title.margin_top = tf_title.margin_right = tf_title.margin_bottom = 0
    p_ti = tf_title.paragraphs[0]
    p_ti.alignment = PP_ALIGN.CENTER
    p_ti.text = "TraceIQ"
    p_ti.font.size = Pt(44)
    p_ti.font.bold = True
    p_ti.font.color.rgb = COLOR_NAVY
    p_ti.font.name = FONT_TITLE

    # Project Subtitle
    tb_sub = s1.shapes.add_textbox(Inches(1.2), Inches(3.3), Inches(10.933), Inches(0.65))
    tf_sub = tb_sub.text_frame
    tf_sub.word_wrap = True
    tf_sub.margin_left = tf_sub.margin_top = tf_sub.margin_right = tf_sub.margin_bottom = 0
    p_sb = tf_sub.paragraphs[0]
    p_sb.alignment = PP_ALIGN.CENTER
    p_sb.text = "An AI-Powered Change Intelligence Platform for Software Dependency Analysis and Deployment Impact Prediction"
    p_sb.font.size = Pt(15)
    p_sb.font.bold = True
    p_sb.font.color.rgb = COLOR_PRIMARY_BLUE
    p_sb.font.name = FONT_BODY

    # Domain Note
    tb_dom = s1.shapes.add_textbox(Inches(1.2), Inches(4.0), Inches(10.933), Inches(0.4))
    tf_dom = tb_dom.text_frame
    tf_dom.word_wrap = True
    tf_dom.margin_left = tf_dom.margin_top = tf_dom.margin_right = tf_dom.margin_bottom = 0
    p_dm = tf_dom.paragraphs[0]
    p_dm.alignment = PP_ALIGN.CENTER
    p_dm.text = "Project Domain: Software Architecture Intelligence & Static Code Analysis"
    p_dm.font.size = Pt(11.5)
    p_dm.font.color.rgb = COLOR_TEXT_MUTED
    p_dm.font.name = FONT_BODY

    # Bottom Cards: Left (Supervisor) and Right (Student Team)
    add_card(s1, Inches(0.8), Inches(4.6), Inches(5.6), Inches(2.2), bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER_STRONG)
    tb_sup = s1.shapes.add_textbox(Inches(1.1), Inches(4.8), Inches(5.0), Inches(1.8))
    tf_sup = tb_sup.text_frame
    tf_sup.word_wrap = True
    tf_sup.margin_left = tf_sup.margin_top = tf_sup.margin_right = tf_sup.margin_bottom = 0

    p_suph = tf_sup.paragraphs[0]
    p_suph.text = "PROJECT SUPERVISOR"
    p_suph.font.size = Pt(11)
    p_suph.font.bold = True
    p_suph.font.color.rgb = COLOR_TRACKER
    p_suph.font.name = FONT_BODY

    p_supn = tf_sup.add_paragraph()
    p_supn.text = "Dr. D. Saraswathi"
    p_supn.font.size = Pt(16)
    p_supn.font.bold = True
    p_supn.font.color.rgb = COLOR_NAVY
    p_supn.font.name = FONT_TITLE

    p_supd = tf_sup.add_paragraph()
    p_supd.text = "Assistant Professor"
    p_supd.font.size = Pt(12)
    p_supd.font.color.rgb = COLOR_TEXT_MUTED
    p_supd.font.name = FONT_BODY

    p_supc = tf_sup.add_paragraph()
    p_supc.text = "Dept. of Computer Science & Engineering and Business Systems\nRGMCET (Autonomous), Nandyal"
    p_supc.font.size = Pt(11)
    p_supc.font.color.rgb = COLOR_TEXT_MUTED
    p_supc.font.name = FONT_BODY

    add_card(s1, Inches(6.933), Inches(4.6), Inches(5.6), Inches(2.2), bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER_STRONG)
    tb_team = s1.shapes.add_textbox(Inches(7.233), Inches(4.8), Inches(5.0), Inches(1.8))
    tf_team = tb_team.text_frame
    tf_team.word_wrap = True
    tf_team.margin_left = tf_team.margin_top = tf_team.margin_right = tf_team.margin_bottom = 0

    p_tmh = tf_team.paragraphs[0]
    p_tmh.text = "PRESENTED BY (STUDENT TEAM)"
    p_tmh.font.size = Pt(11)
    p_tmh.font.bold = True
    p_tmh.font.color.rgb = COLOR_TRACKER
    p_tmh.font.name = FONT_BODY

    team_members = [
        ("Pasupuleti Himavarshini", "23091A3416"),
        ("M. Pranay", "23091A3428"),
        ("Kavireddy Venkat", "23091A3451")
    ]
    for name, roll in team_members:
        p_tm = tf_team.add_paragraph()
        p_tm.text = f"•  {name}  —  {roll}"
        p_tm.font.size = Pt(12)
        p_tm.font.bold = True
        p_tm.font.color.rgb = COLOR_NAVY
        p_tm.font.name = FONT_BODY

    p_tmd = tf_team.add_paragraph()
    p_tmd.text = "   B.Tech IV Year, Dept. of CSE & BS"
    p_tmd.font.size = Pt(10.5)
    p_tmd.font.color.rgb = COLOR_TEXT_MUTED
    p_tmd.font.name = FONT_BODY

    add_footer(s1, 1)

    # =========================================================================
    # SLIDE 2: Presentation Outline (Contents)
    # =========================================================================
    s2 = prs.slides.add_slide(blank_layout)
    set_slide_background(s2)
    add_header(s2, "02 • AGENDA", "Presentation Outline", "Roadmap of topics presented for the First Project Review.")

    agenda_items = [
        ("01", "Introduction & Problem Statement", "Software dependency challenges and pre-deployment risk motivation"),
        ("02", "Literature Review & Research Gap", "Summary of key literature findings and identified technical gaps"),
        ("03", "Project Objectives", "Four approved objectives, highlighting Objective 1 as the current focus"),
        ("04", "Objective 1: System Workflow", "Step-by-step pipeline from codebase upload to interactive graph"),
        ("05", "Objective 1: Implementation", "Multi-language parsers, symbol resolution, and architecture model"),
        ("06", "Demo: Repository Ingestion & Inventory", "Live application view: codebase upload, file tree, and inventory metrics"),
        ("07", "Demo: Architecture Graph", "Live application view: reconstructed component nodes and dependency edges"),
        ("08", "Demo: Source Code Evidence", "Live application view: verifiable proof linking dependencies to source lines"),
        ("09", "Testing and Results", "Multi-language benchmark evaluation and automated test suite outcomes"),
        ("10", "Challenges and Solutions", "Key technical challenges encountered during Objective 1 and solutions"),
        ("11", "Current Progress & Future Work", "Summary of completed work, ongoing tasks, and future project phases"),
        ("12", "Conclusion", "Summary of achievements for Objective 1 and next review milestones"),
        ("13", "Questions & Discussion", "Dedicated review discussion and committee feedback session")
    ]

    col_w = Inches(5.6)
    row_h = Inches(0.68)
    gap_y = Inches(0.08)
    top_start = Inches(1.75)

    for idx, (num, title, desc) in enumerate(agenda_items):
        is_right = idx >= 7
        col_x = Inches(6.933) if is_right else Inches(0.8)
        row_idx = idx - 7 if is_right else idx
        item_y = top_start + row_idx * (row_h + gap_y)

        add_card(s2, col_x, item_y, col_w, row_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)

        badge = s2.shapes.add_shape(MSO_SHAPE.RECTANGLE, col_x + Inches(0.12), item_y + Inches(0.12), Inches(0.44), Inches(0.44))
        badge.fill.solid()
        badge.fill.fore_color.rgb = COLOR_CARD_ACCENT
        badge.line.color.rgb = COLOR_BORDER_STRONG
        badge.line.width = Pt(1)
        tf_b = badge.text_frame
        tf_b.margin_left = tf_b.margin_top = tf_b.margin_right = tf_b.margin_bottom = 0
        p_b = tf_b.paragraphs[0]
        p_b.alignment = PP_ALIGN.CENTER
        p_b.text = num
        p_b.font.size = Pt(11)
        p_b.font.bold = True
        p_b.font.color.rgb = COLOR_PRIMARY_BLUE
        p_b.font.name = FONT_BODY

        tb_text = s2.shapes.add_textbox(col_x + Inches(0.68), item_y + Inches(0.08), col_w - Inches(0.78), row_h - Inches(0.16))
        tf_text = tb_text.text_frame
        tf_text.word_wrap = True
        tf_text.margin_left = tf_text.margin_top = tf_text.margin_right = tf_text.margin_bottom = 0
        p_t = tf_text.paragraphs[0]
        p_t.text = title
        p_t.font.size = Pt(11.5)
        p_t.font.bold = True
        p_t.font.color.rgb = COLOR_NAVY
        p_t.font.name = FONT_BODY

        p_d = tf_text.add_paragraph()
        p_d.text = desc
        p_d.font.size = Pt(9.5)
        p_d.font.color.rgb = COLOR_TEXT_MUTED
        p_d.font.name = FONT_BODY

    add_footer(s2, 2)

    # =========================================================================
    # SLIDE 3: Introduction & Problem Statement
    # =========================================================================
    s3 = prs.slides.add_slide(blank_layout)
    set_slide_background(s3)
    add_header(s3, "03 • CONTEXT", "Introduction & Problem Statement", "Understanding software dependencies and mitigating deployment risks before release.")

    add_card(s3, Inches(0.8), Inches(1.75), Inches(6.5), Inches(5.0), bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
    tb_intro = s3.shapes.add_textbox(Inches(1.1), Inches(1.95), Inches(5.9), Inches(4.6))
    tf_intro = tb_intro.text_frame
    tf_intro.word_wrap = True
    tf_intro.margin_left = tf_intro.margin_top = tf_intro.margin_right = tf_intro.margin_bottom = 0

    p_ih = tf_intro.paragraphs[0]
    p_ih.text = "BACKGROUND & MOTIVATION"
    p_ih.font.size = Pt(12)
    p_ih.font.bold = True
    p_ih.font.color.rgb = COLOR_TRACKER
    p_ih.font.name = FONT_BODY

    intro_points = [
        ("Interconnected Software Systems", "Modern enterprise applications consist of interconnected services, REST APIs, shared libraries, business modules, and database schemas."),
        ("The Hidden Ripple Effect", "A modification to an API contract or database field often propagates unexpected side-effects across downstream dependent components."),
        ("Manual Analysis Bottleneck", "Developers currently rely on manual code inspection and tribal knowledge, which becomes error-prone and incomplete as applications scale."),
        ("The Proactive Approach", "TraceIQ reconstructs software architecture directly from source code to reveal all dependencies and potential risks before changes are merged.")
    ]

    for title, desc in intro_points:
        p_t = tf_intro.add_paragraph()
        p_t.text = f"•  {title}"
        p_t.font.size = Pt(12.5)
        p_t.font.bold = True
        p_t.font.color.rgb = COLOR_NAVY
        p_t.font.name = FONT_BODY
        p_d = tf_intro.add_paragraph()
        p_d.text = f"    {desc}"
        p_d.font.size = Pt(11)
        p_d.font.color.rgb = COLOR_TEXT_MUTED
        p_d.font.name = FONT_BODY

    add_card(s3, Inches(7.5), Inches(1.75), Inches(5.033), Inches(2.1), bg_color=COLOR_CARD_ACCENT, border_color=COLOR_BORDER_STRONG)
    tb_ci = s3.shapes.add_textbox(Inches(7.8), Inches(1.95), Inches(4.433), Inches(1.7))
    tf_ci = tb_ci.text_frame
    tf_ci.word_wrap = True
    tf_ci.margin_left = tf_ci.margin_top = tf_ci.margin_right = tf_ci.margin_bottom = 0

    p_cih = tf_ci.paragraphs[0]
    p_cih.text = "CORE PROJECT CONCEPT"
    p_cih.font.size = Pt(11)
    p_cih.font.bold = True
    p_cih.font.color.rgb = COLOR_PRIMARY_BLUE
    p_cih.font.name = FONT_BODY

    p_cit = tf_ci.add_paragraph()
    p_cit.text = "“Understand the architecture before changing it.”"
    p_cit.font.size = Pt(14)
    p_cit.font.bold = True
    p_cit.font.color.rgb = COLOR_NAVY
    p_cit.font.name = FONT_TITLE

    p_cid = tf_ci.add_paragraph()
    p_cid.text = "TraceIQ creates an architecture-aware environment where system relationships and change propagation can be analyzed proactively rather than discovered as runtime failures."
    p_cid.font.size = Pt(11)
    p_cid.font.color.rgb = COLOR_TEXT_MUTED
    p_cid.font.name = FONT_BODY

    add_card(s3, Inches(7.5), Inches(4.05), Inches(5.033), Inches(2.7), bg_color=COLOR_CARD_BG, border_color=COLOR_TRACKER)
    tb_ps = s3.shapes.add_textbox(Inches(7.8), Inches(4.25), Inches(4.433), Inches(2.3))
    tf_ps = tb_ps.text_frame
    tf_ps.word_wrap = True
    tf_ps.margin_left = tf_ps.margin_top = tf_ps.margin_right = tf_ps.margin_bottom = 0

    p_psh = tf_ps.paragraphs[0]
    p_psh.text = "APPROVED PROBLEM STATEMENT"
    p_psh.font.size = Pt(11)
    p_psh.font.bold = True
    p_psh.font.color.rgb = COLOR_TRACKER
    p_psh.font.name = FONT_BODY

    p_pst = tf_ps.add_paragraph()
    p_pst.text = "“Modern software systems contain interconnected services, libraries, APIs, modules, and databases, where a change in one component can propagate through dependencies and create unexpected system-level and deployment risks.”"
    p_pst.font.size = Pt(12)
    p_pst.font.bold = True
    p_pst.font.color.rgb = COLOR_NAVY
    p_pst.font.name = FONT_TITLE

    p_psn = tf_ps.add_paragraph()
    p_psn.text = "— Approved Project Problem Definition (TraceIQ Zeroth Review, RGMCET)"
    p_psn.font.size = Pt(10)
    p_psn.font.color.rgb = COLOR_TEXT_MUTED
    p_psn.font.name = FONT_BODY

    add_footer(s3, 3)

    # =========================================================================
    # SLIDE 4: Literature Review & Research Gap
    # =========================================================================
    s4 = prs.slides.add_slide(blank_layout)
    set_slide_background(s4)
    add_header(s4, "04 • RELATED WORK", "Literature Review & Research Gap", "Analysis of existing research and the specific technical gaps addressed by TraceIQ.")

    rows = 4
    cols = 3
    left = Inches(0.8)
    top = Inches(1.75)
    width = Inches(11.733)
    height = Inches(2.7)

    table_shape = s4.shapes.add_table(rows, cols, left, top, width, height)
    table = table_shape.table
    table.columns[0].width = Inches(3.2)
    table.columns[1].width = Inches(4.3)
    table.columns[2].width = Inches(4.233)

    headers = ["Research Paper / Approach", "Main Contribution", "Limitation / Identified Gap"]
    for col_idx, h_text in enumerate(headers):
        cell = table.cell(0, col_idx)
        cell.fill.solid()
        cell.fill.fore_color.rgb = COLOR_PRIMARY_BLUE
        cell.margin_left = cell.margin_right = Inches(0.12)
        cell.margin_top = cell.margin_bottom = Inches(0.08)
        p = cell.text_frame.paragraphs[0]
        p.text = h_text
        p.font.size = Pt(11.5)
        p.font.bold = True
        p.font.color.rgb = COLOR_WHITE
        p.font.name = FONT_BODY

    lit_data = [
        ("Cerny et al. (SANER 2025)\nMicroservice Architecture Recovery",
         "Reconstructs microservice architecture boundaries from multi-language source code using static analysis.",
         "Focuses strictly on service boundaries; lacks change propagation tracking and pre-deployment risk evaluation."),
        ("Cai et al. (IEEE TVCG 2025)\nVisual Analytics for Call Graphs",
         "Provides interactive visualization tools for software call graphs and dependency networks.",
         "Purely visual layout without automated linking between graph edges and verifiable source-code line evidence."),
        ("Bakhtin et al. (ICSA 2025)\nArchitecture Drift Detection",
         "Identifies drift and inconsistencies between documented architecture designs and actual source code.",
         "Focuses on post-facto conformance checking; does not simulate the blast radius of proposed changes prior to commit.")
    ]

    for row_idx, data in enumerate(lit_data, start=1):
        bg = COLOR_WHITE if row_idx % 2 == 1 else COLOR_CARD_BG
        for col_idx, text in enumerate(data):
            cell = table.cell(row_idx, col_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = bg
            cell.margin_left = cell.margin_right = Inches(0.12)
            cell.margin_top = cell.margin_bottom = Inches(0.08)
            p = cell.text_frame.paragraphs[0]
            p.text = text
            p.font.size = Pt(10.5)
            p.font.color.rgb = COLOR_TEXT_DARK
            p.font.name = FONT_BODY
            if col_idx == 0:
                p.font.bold = True

    add_card(s4, Inches(0.8), Inches(4.7), Inches(11.733), Inches(2.05), bg_color=COLOR_CARD_ACCENT, border_color=COLOR_BORDER_STRONG)
    tb_gap = s4.shapes.add_textbox(Inches(1.1), Inches(4.85), Inches(11.133), Inches(1.75))
    tf_gap = tb_gap.text_frame
    tf_gap.word_wrap = True
    tf_gap.margin_left = tf_gap.margin_top = tf_gap.margin_right = tf_gap.margin_bottom = 0

    p_gh = tf_gap.paragraphs[0]
    p_gh.text = "RESEARCH GAPS ADDRESSED BY TRACEIQ"
    p_gh.font.size = Pt(11.5)
    p_gh.font.bold = True
    p_gh.font.color.rgb = COLOR_PRIMARY_BLUE
    p_gh.font.name = FONT_BODY

    gaps = [
        ("Disjoint Tooling", "Existing solutions treat architecture reconstruction, dependency tracing, and risk analysis as isolated tools rather than an end-to-end continuous intelligence pipeline."),
        ("Absence of Verifiable Evidence", "Current visualization systems display abstract boxes and lines without traceable references linking dependencies back to exact source file paths and line numbers."),
        ("Reactive vs. Proactive Analysis", "Industry workflows detect deployment regressions reactively through failed integration tests or production outages, lacking pre-change impact simulation.")
    ]

    for title, desc in gaps:
        p_g = tf_gap.add_paragraph()
        p_g.text = f"•  {title}:  {desc}"
        p_g.font.size = Pt(11)
        p_g.font.color.rgb = COLOR_TEXT_DARK
        p_g.font.name = FONT_BODY

    add_footer(s4, 4)

    # =========================================================================
    # SLIDE 5: Project Objectives
    # =========================================================================
    s5 = prs.slides.add_slide(blank_layout)
    set_slide_background(s5)
    add_header(s5, "05 • OBJECTIVES", "Project Objectives", "Four approved objectives spanning architecture reconstruction to decision support.")

    c_w = Inches(5.6)
    c_h = Inches(2.4)
    x1 = Inches(0.8)
    x2 = Inches(6.933)
    y1 = Inches(1.75)
    y2 = Inches(4.35)

    add_card(s5, x1, y1, c_w, c_h, bg_color=COLOR_CARD_ACCENT, border_color=COLOR_ACCENT_BLUE)
    tb_o1 = s5.shapes.add_textbox(x1 + Inches(0.25), y1 + Inches(0.2), c_w - Inches(0.5), c_h - Inches(0.4))
    tf_o1 = tb_o1.text_frame
    tf_o1.word_wrap = True
    tf_o1.margin_left = tf_o1.margin_top = tf_o1.margin_right = tf_o1.margin_bottom = 0

    p_o1h = tf_o1.paragraphs[0]
    p_o1h.text = "OBJECTIVE 1 — CURRENT FOCUS (FIRST REVIEW)"
    p_o1h.font.size = Pt(11)
    p_o1h.font.bold = True
    p_o1h.font.color.rgb = COLOR_ACCENT_BLUE
    p_o1h.font.name = FONT_BODY

    p_o1t = tf_o1.add_paragraph()
    p_o1t.text = "Automated Architecture Analysis"
    p_o1t.font.size = Pt(16)
    p_o1t.font.bold = True
    p_o1t.font.color.rgb = COLOR_NAVY
    p_o1t.font.name = FONT_TITLE

    p_o1d = tf_o1.add_paragraph()
    p_o1d.text = "Build an automated architecture analysis framework that ingests codebases to extract components (services, modules, APIs, databases) and reconstructs interactive dependency graphs with verifiable source evidence."
    p_o1d.font.size = Pt(11)
    p_o1d.font.color.rgb = COLOR_TEXT_DARK
    p_o1d.font.name = FONT_BODY

    p_o1s = tf_o1.add_paragraph()
    p_o1s.text = "Status: Implemented & Demonstrated in this Review"
    p_o1s.font.size = Pt(10.5)
    p_o1s.font.bold = True
    p_o1s.font.color.rgb = COLOR_SUCCESS
    p_o1s.font.name = FONT_BODY

    add_card(s5, x2, y1, c_w, c_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
    tb_o2 = s5.shapes.add_textbox(x2 + Inches(0.25), y1 + Inches(0.2), c_w - Inches(0.5), c_h - Inches(0.4))
    tf_o2 = tb_o2.text_frame
    tf_o2.word_wrap = True
    tf_o2.margin_left = tf_o2.margin_top = tf_o2.margin_right = tf_o2.margin_bottom = 0

    p_o2h = tf_o2.paragraphs[0]
    p_o2h.text = "OBJECTIVE 2"
    p_o2h.font.size = Pt(11)
    p_o2h.font.bold = True
    p_o2h.font.color.rgb = COLOR_TEXT_MUTED
    p_o2h.font.name = FONT_BODY

    p_o2t = tf_o2.add_paragraph()
    p_o2t.text = "Dependency and Risk Analysis"
    p_o2t.font.size = Pt(16)
    p_o2t.font.bold = True
    p_o2t.font.color.rgb = COLOR_NAVY
    p_o2t.font.name = FONT_TITLE

    p_o2d = tf_o2.add_paragraph()
    p_o2d.text = "Identify critical services, high-risk dependencies, and single points of failure through graph topology metrics, centrality calculations, and failure propagation modeling."
    p_o2d.font.size = Pt(11)
    p_o2d.font.color.rgb = COLOR_TEXT_MUTED
    p_o2d.font.name = FONT_BODY

    p_o2s = tf_o2.add_paragraph()
    p_o2s.text = "Status: Planned for Second Project Review"
    p_o2s.font.size = Pt(10.5)
    p_o2s.font.color.rgb = COLOR_TEXT_MUTED
    p_o2s.font.name = FONT_BODY

    add_card(s5, x1, y2, c_w, c_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
    tb_o3 = s5.shapes.add_textbox(x1 + Inches(0.25), y2 + Inches(0.2), c_w - Inches(0.5), c_h - Inches(0.4))
    tf_o3 = tb_o3.text_frame
    tf_o3.word_wrap = True
    tf_o3.margin_left = tf_o3.margin_top = tf_o3.margin_right = tf_o3.margin_bottom = 0

    p_o3h = tf_o3.paragraphs[0]
    p_o3h.text = "OBJECTIVE 3"
    p_o3h.font.size = Pt(11)
    p_o3h.font.bold = True
    p_o3h.font.color.rgb = COLOR_TEXT_MUTED
    p_o3h.font.name = FONT_BODY

    p_o3t = tf_o3.add_paragraph()
    p_o3t.text = "Change-Impact Analysis"
    p_o3t.font.size = Pt(16)
    p_o3t.font.bold = True
    p_o3t.font.color.rgb = COLOR_NAVY
    p_o3t.font.name = FONT_TITLE

    p_o3d = tf_o3.add_paragraph()
    p_o3d.text = "Trace dependency propagation paths across components and predict the blast radius of proposed source-code changes before deployment to prevent unintended regressions."
    p_o3d.font.size = Pt(11)
    p_o3d.font.color.rgb = COLOR_TEXT_MUTED
    p_o3d.font.name = FONT_BODY

    p_o3s = tf_o3.add_paragraph()
    p_o3s.text = "Status: Planned for Third Project Review"
    p_o3s.font.size = Pt(10.5)
    p_o3s.font.color.rgb = COLOR_TEXT_MUTED
    p_o3s.font.name = FONT_BODY

    add_card(s5, x2, y2, c_w, c_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
    tb_o4 = s5.shapes.add_textbox(x2 + Inches(0.25), y2 + Inches(0.2), c_w - Inches(0.5), c_h - Inches(0.4))
    tf_o4 = tb_o4.text_frame
    tf_o4.word_wrap = True
    tf_o4.margin_left = tf_o4.margin_top = tf_o4.margin_right = tf_o4.margin_bottom = 0

    p_o4h = tf_o4.paragraphs[0]
    p_o4h.text = "OBJECTIVE 4"
    p_o4h.font.size = Pt(11)
    p_o4h.font.bold = True
    p_o4h.font.color.rgb = COLOR_TEXT_MUTED
    p_o4h.font.name = FONT_BODY

    p_o4t = tf_o4.add_paragraph()
    p_o4t.text = "Decision Support & Governance"
    p_o4t.font.size = Pt(16)
    p_o4t.font.bold = True
    p_o4t.font.color.rgb = COLOR_NAVY
    p_o4t.font.name = FONT_TITLE

    p_o4d = tf_o4.add_paragraph()
    p_o4d.text = "Provide interactive architecture exploration, actionable risk summaries, and structured technical recommendations to guide engineering and deployment decisions."
    p_o4d.font.size = Pt(11)
    p_o4d.font.color.rgb = COLOR_TEXT_MUTED
    p_o4d.font.name = FONT_BODY

    p_o4s = tf_o4.add_paragraph()
    p_o4s.text = "Status: Planned for Final Project Review"
    p_o4s.font.size = Pt(10.5)
    p_o4s.font.color.rgb = COLOR_TEXT_MUTED
    p_o4s.font.name = FONT_BODY

    add_footer(s5, 5)

    # =========================================================================
    # SLIDE 6: Objective 1: System Workflow
    # =========================================================================
    s6 = prs.slides.add_slide(blank_layout)
    set_slide_background(s6)
    add_header(s6, "06 • SYSTEM WORKFLOW", "Objective 1: System Workflow", "End-to-end processing pipeline from codebase archive upload to interactive graph visualization.")

    steps = [
        ("1. Upload", "ZIP archive uploaded via web interface"),
        ("2. Extraction", "Archive validation & file inventory catalog"),
        ("3. Parsing", "Multi-language AST & lexical token parsing"),
        ("4. Resolution", "Symbol indexing & call-graph resolution"),
        ("5. Graphing", "React Flow node & edge layout model"),
        ("6. Evidence", "Edge-to-source line/file reference linking")
    ]

    card_w = Inches(1.78)
    card_h = Inches(1.15)
    gap_x = Inches(0.21)
    start_x = Inches(0.8)
    row_y = Inches(1.75)

    for i, (st_num, st_desc) in enumerate(steps):
        cx = start_x + i * (card_w + gap_x)
        add_card(s6, cx, row_y, card_w, card_h, bg_color=COLOR_CARD_ACCENT if i == 0 else COLOR_CARD_BG, border_color=COLOR_BORDER_STRONG)

        tb_step = s6.shapes.add_textbox(cx + Inches(0.08), row_y + Inches(0.1), card_w - Inches(0.16), card_h - Inches(0.2))
        tf_step = tb_step.text_frame
        tf_step.word_wrap = True
        tf_step.margin_left = tf_step.margin_top = tf_step.margin_right = tf_step.margin_bottom = 0

        p_snum = tf_step.paragraphs[0]
        p_snum.alignment = PP_ALIGN.CENTER
        p_snum.text = st_num
        p_snum.font.size = Pt(11.5)
        p_snum.font.bold = True
        p_snum.font.color.rgb = COLOR_PRIMARY_BLUE
        p_snum.font.name = FONT_BODY

        p_sdesc = tf_step.add_paragraph()
        p_sdesc.alignment = PP_ALIGN.CENTER
        p_sdesc.text = st_desc
        p_sdesc.font.size = Pt(9.5)
        p_sdesc.font.color.rgb = COLOR_TEXT_MUTED
        p_sdesc.font.name = FONT_BODY

        if i < len(steps) - 1:
            arrow_x = cx + card_w
            tb_arr = s6.shapes.add_textbox(arrow_x, row_y + Inches(0.35), gap_x, Inches(0.45))
            tf_arr = tb_arr.text_frame
            tf_arr.word_wrap = False
            tf_arr.margin_left = tf_arr.margin_top = tf_arr.margin_right = tf_arr.margin_bottom = 0
            p_arr = tf_arr.paragraphs[0]
            p_arr.alignment = PP_ALIGN.CENTER
            p_arr.text = "→"
            p_arr.font.size = Pt(16)
            p_arr.font.bold = True
            p_arr.font.color.rgb = COLOR_TRACKER
            p_arr.font.name = FONT_BODY

    grp_w = Inches(3.75)
    grp_h = Inches(3.55)
    grp_y = Inches(3.2)
    g_x1 = Inches(0.8)
    g_x2 = Inches(4.79)
    g_x3 = Inches(8.78)

    stage_groups = [
        (g_x1, "Stages 1 & 2: Ingestion & Inventory",
         [("Safe Archive Decompression", "Validates ZIP structure, strips path traversal threats (Zip Slip), and extracts codebase into an isolated working directory."),
          ("Source File Filtering", "Ignores binary artifacts (.class, .jar, .pyc, node_modules) and catalogs valid source files by extension and directory."),
          ("Repository Inventory", "Computes file-count, total lines of code, and multi-language distribution across Java, Python, and TypeScript.")]),
        (g_x2, "Stages 3 & 4: Parsing & Resolution",
         [("Multi-Language Parsers", "Executes dedicated parsers for Java (Spring), Python (FastAPI/Flask), and TypeScript (Express) to extract components."),
          ("Global Symbol Table", "Indexes all declared classes, methods, endpoints, and interfaces across the entire repository to enable cross-file linking."),
          ("Call-Graph Disambiguation", "Resolves invocations to concrete target definitions, matching imports and namespaces while eliminating naming collisions.")]),
        (g_x3, "Stages 5 & 6: Graph & Evidence",
         [("Canonical Architecture Model", "Standardizes components into Controllers, Services, Repositories, APIs, and Models with directed dependency edges."),
          ("Interactive React Flow Canvas", "Renders the architecture graph with semantic layer grouping, search filtering, and zoom/pan navigation controls."),
          ("Source-Level Evidence Linking", "Attaches exact source file paths, line ranges, and code snippets to every reconstructed edge for instant verification.")])
    ]

    for gx, g_title, items in stage_groups:
        add_card(s6, gx, grp_y, grp_w, grp_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
        tb_g = s6.shapes.add_textbox(gx + Inches(0.2), grp_y + Inches(0.15), grp_w - Inches(0.4), grp_h - Inches(0.3))
        tf_g = tb_g.text_frame
        tf_g.word_wrap = True
        tf_g.margin_left = tf_g.margin_top = tf_g.margin_right = tf_g.margin_bottom = 0

        p_gh = tf_g.paragraphs[0]
        p_gh.text = g_title
        p_gh.font.size = Pt(12)
        p_gh.font.bold = True
        p_gh.font.color.rgb = COLOR_NAVY
        p_gh.font.name = FONT_TITLE

        for item_title, item_desc in items:
            p_it = tf_g.add_paragraph()
            p_it.text = f"•  {item_title}:"
            p_it.font.size = Pt(10.5)
            p_it.font.bold = True
            p_it.font.color.rgb = COLOR_PRIMARY_BLUE
            p_it.font.name = FONT_BODY

            p_id = tf_g.add_paragraph()
            p_id.text = f"    {item_desc}"
            p_id.font.size = Pt(9.5)
            p_id.font.color.rgb = COLOR_TEXT_MUTED
            p_id.font.name = FONT_BODY

    add_footer(s6, 6)

    # =========================================================================
    # SLIDE 7: Objective 1: Implementation Details
    # =========================================================================
    s7 = prs.slides.add_slide(blank_layout)
    set_slide_background(s7)
    add_header(s7, "07 • IMPLEMENTATION", "Objective 1: Implementation Details", "Technical breakdown of static code analyzers, symbol resolution, and architecture modeling.")

    col_w = Inches(3.75)
    col_h = Inches(5.0)
    col_y = Inches(1.75)
    x1 = Inches(0.8)
    x2 = Inches(4.79)
    x3 = Inches(8.78)

    pillars = [
        (x1, "Multi-Language Static Parsers",
         [("Java / Spring Boot Analyzer",
           "• Parses .java source files to identify Spring annotations: @RestController, @Service, @Repository, and @Entity.\n• Extracts class inheritance (extends), interface implementation (implements), and method-call invocations."),
          ("Python / FastAPI Analyzer",
           "• Uses Python's native Abstract Syntax Tree (ast) module for AST traversal.\n• Extracts FastAPI route decorators (@app.get, @router.post), Pydantic schemas, function definitions, and module imports."),
          ("TypeScript / Node.js Analyzer",
           "• Parses ES6 import/export statements and CommonJS require() calls.\n• Identifies Express router definitions (app.use(), router.get()), controller handlers, and middleware chains.")]),
        (x2, "Symbol Resolution Engine",
         [("Unified Symbol Registry",
           "• Catalogs all declared classes, interfaces, and methods in a project-wide symbol dictionary to enable multi-file dependency matching."),
          ("Namespace & Import Resolution",
           "• Matches unqualified symbol names to fully qualified targets using explicit import statements and package declarations."),
          ("Collision & Ambiguity Handling",
           "• Disambiguates duplicate class names across subpackages by verifying relative directory hierarchies."),
          ("Lexical Noise Stripping",
           "• Pre-filters comment blocks, docstrings, and string literals to prevent spurious false-positive dependency links.")]),
        (x3, "Architecture Modeling & UI",
         [("Canonical Node-Link Schema",
           "• Standardizes components into Controllers, Services, Repositories, APIs, and Data Models with typed relationships (calls, imports, routes)."),
          ("Interactive React Flow Canvas",
           "• Renders architecture graph with semantic layer layout, custom colored nodes, drag-and-drop navigation, and zoom controls."),
          ("Traceable Source Evidence",
           "• Every edge maps directly to source-code proof: file path, line numbers, and the code snippet that triggered the relationship."),
          ("Side-Drawer Inspector",
           "• Selecting any node or edge displays its extracted metadata, incoming/outgoing dependencies, and source evidence.")])
    ]

    for cx, title, items in pillars:
        add_card(s7, cx, col_y, col_w, col_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
        tb_p = s7.shapes.add_textbox(cx + Inches(0.2), col_y + Inches(0.18), col_w - Inches(0.4), col_h - Inches(0.36))
        tf_p = tb_p.text_frame
        tf_p.word_wrap = True
        tf_p.margin_left = tf_p.margin_top = tf_p.margin_right = tf_p.margin_bottom = 0

        p_ph = tf_p.paragraphs[0]
        p_ph.text = title
        p_ph.font.size = Pt(13)
        p_ph.font.bold = True
        p_ph.font.color.rgb = COLOR_NAVY
        p_ph.font.name = FONT_TITLE

        for item_title, item_body in items:
            p_it = tf_p.add_paragraph()
            p_it.text = item_title
            p_it.font.size = Pt(11)
            p_it.font.bold = True
            p_it.font.color.rgb = COLOR_PRIMARY_BLUE
            p_it.font.name = FONT_BODY

            p_ib = tf_p.add_paragraph()
            p_ib.text = item_body
            p_ib.font.size = Pt(9.5)
            p_ib.font.color.rgb = COLOR_TEXT_DARK
            p_ib.font.name = FONT_BODY

    add_footer(s7, 7)

    # =========================================================================
    # SLIDE 8: Application Demo: Repository Upload and File Inventory
    # =========================================================================
    s8 = prs.slides.add_slide(blank_layout)
    set_slide_background(s8)
    add_header(s8, "08 • SYSTEM DEMONSTRATION", "Application Demo: Repository Upload & File Inventory",
               "User workflow for uploading a codebase archive and cataloging repository contents.")

    img_card_x = Inches(1.2)
    img_card_y = Inches(1.65)
    img_card_w = Inches(10.933)
    img_card_h = Inches(3.9)

    add_card(s8, img_card_x, img_card_y, img_card_w, img_card_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER_STRONG)

    img1 = os.path.join(reports_dir, "workspace_from_landing.png")
    if os.path.exists(img1):
        s8.shapes.add_picture(img1, img_card_x + Inches(0.1), img_card_y + Inches(0.1), img_card_w - Inches(0.2), img_card_h - Inches(0.2))

    # Explanation Card directly beneath screenshot
    exp_y = Inches(5.68)
    exp_h = Inches(1.18)
    add_card(s8, img_card_x, exp_y, img_card_w, exp_h, bg_color=COLOR_CARD_ACCENT, border_color=COLOR_BORDER_STRONG)
    tb_e8 = s8.shapes.add_textbox(img_card_x + Inches(0.2), exp_y + Inches(0.1), img_card_w - Inches(0.4), exp_h - Inches(0.2))
    tf_e8 = tb_e8.text_frame
    tf_e8.word_wrap = True
    tf_e8.margin_left = tf_e8.margin_top = tf_e8.margin_right = tf_e8.margin_bottom = 0

    p_e8h = tf_e8.paragraphs[0]
    p_e8h.text = "KEY CAPABILITIES DEMONSTRATED:"
    p_e8h.font.size = Pt(11)
    p_e8h.font.bold = True
    p_e8h.font.color.rgb = COLOR_PRIMARY_BLUE
    p_e8h.font.name = FONT_BODY

    p_e8_1 = tf_e8.add_paragraph()
    p_e8_1.text = "•  User Ingestion: The user uploads a project codebase as a standard ZIP archive directly through the web interface."
    p_e8_1.font.size = Pt(10.5)
    p_e8_1.font.color.rgb = COLOR_TEXT_DARK
    p_e8_1.font.name = FONT_BODY

    p_e8_2 = tf_e8.add_paragraph()
    p_e8_2.text = "•  Automated Cataloging: TraceIQ safely extracts files, excludes non-source binaries, and categorizes files by language and directory."
    p_e8_2.font.size = Pt(10.5)
    p_e8_2.font.color.rgb = COLOR_TEXT_DARK
    p_e8_2.font.name = FONT_BODY

    p_e8_3 = tf_e8.add_paragraph()
    p_e8_3.text = "•  Workspace Metrics: Displays total file count, supported language distribution (Java, Python, TypeScript), and project size."
    p_e8_3.font.size = Pt(10.5)
    p_e8_3.font.color.rgb = COLOR_TEXT_DARK
    p_e8_3.font.name = FONT_BODY

    add_footer(s8, 8)

    # =========================================================================
    # SLIDE 9: Application Demo: Architecture Graph
    # =========================================================================
    s9 = prs.slides.add_slide(blank_layout)
    set_slide_background(s9)
    add_header(s9, "09 • SYSTEM DEMONSTRATION", "Application Demo: Architecture Graph",
               "Interactive visualization of reconstructed components and dependency relationships.")

    add_card(s9, img_card_x, img_card_y, img_card_w, img_card_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER_STRONG)

    img2 = os.path.join(reports_dir, "live_cleaned_architecture.png")
    if os.path.exists(img2):
        s9.shapes.add_picture(img2, img_card_x + Inches(0.1), img_card_y + Inches(0.1), img_card_w - Inches(0.2), img_card_h - Inches(0.2))

    add_card(s9, img_card_x, exp_y, img_card_w, exp_h, bg_color=COLOR_CARD_ACCENT, border_color=COLOR_BORDER_STRONG)
    tb_e9 = s9.shapes.add_textbox(img_card_x + Inches(0.2), exp_y + Inches(0.1), img_card_w - Inches(0.4), exp_h - Inches(0.2))
    tf_e9 = tb_e9.text_frame
    tf_e9.word_wrap = True
    tf_e9.margin_left = tf_e9.margin_top = tf_e9.margin_right = tf_e9.margin_bottom = 0

    p_e9h = tf_e9.paragraphs[0]
    p_e9h.text = "KEY CAPABILITIES DEMONSTRATED:"
    p_e9h.font.size = Pt(11)
    p_e9h.font.bold = True
    p_e9h.font.color.rgb = COLOR_PRIMARY_BLUE
    p_e9h.font.name = FONT_BODY

    p_e9_1 = tf_e9.add_paragraph()
    p_e9_1.text = "•  Component Visualization: Displays software components organized into semantic architectural layers (Controllers, Services, Repositories)."
    p_e9_1.font.size = Pt(10.5)
    p_e9_1.font.color.rgb = COLOR_TEXT_DARK
    p_e9_1.font.name = FONT_BODY

    p_e9_2 = tf_e9.add_paragraph()
    p_e9_2.text = "•  Dependency Relationships: Directed edges represent inter-component connections such as service invocations, API routes, and imports."
    p_e9_2.font.size = Pt(10.5)
    p_e9_2.font.color.rgb = COLOR_TEXT_DARK
    p_e9_2.font.name = FONT_BODY

    p_e9_3 = tf_e9.add_paragraph()
    p_e9_3.text = "•  Interactive Navigation: Users can pan, zoom, search components by name, and inspect node attributes to understand system structure."
    p_e9_3.font.size = Pt(10.5)
    p_e9_3.font.color.rgb = COLOR_TEXT_DARK
    p_e9_3.font.name = FONT_BODY

    add_footer(s9, 9)

    # =========================================================================
    # SLIDE 10: Application Demo: Source Code Evidence
    # =========================================================================
    s10 = prs.slides.add_slide(blank_layout)
    set_slide_background(s10)
    add_header(s10, "10 • SYSTEM DEMONSTRATION", "Application Demo: Source Code Evidence",
               "Verifiable traceability linking graph components and relationships directly to source code.")

    add_card(s10, img_card_x, img_card_y, img_card_w, img_card_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER_STRONG)

    img3 = os.path.join(reports_dir, "live_cleaned_evidence.png")
    if os.path.exists(img3):
        s10.shapes.add_picture(img3, img_card_x + Inches(0.1), img_card_y + Inches(0.1), img_card_w - Inches(0.2), img_card_h - Inches(0.2))

    add_card(s10, img_card_x, exp_y, img_card_w, exp_h, bg_color=COLOR_CARD_ACCENT, border_color=COLOR_BORDER_STRONG)
    tb_e10 = s10.shapes.add_textbox(img_card_x + Inches(0.2), exp_y + Inches(0.1), img_card_w - Inches(0.4), exp_h - Inches(0.2))
    tf_e10 = tb_e10.text_frame
    tf_e10.word_wrap = True
    tf_e10.margin_left = tf_e10.margin_top = tf_e10.margin_right = tf_e10.margin_bottom = 0

    p_e10h = tf_e10.paragraphs[0]
    p_e10h.text = "KEY CAPABILITIES DEMONSTRATED:"
    p_e10h.font.size = Pt(11)
    p_e10h.font.bold = True
    p_e10h.font.color.rgb = COLOR_PRIMARY_BLUE
    p_e10h.font.name = FONT_BODY

    p_e10_1 = tf_e10.add_paragraph()
    p_e10_1.text = "•  Traceable Proof: Every node and dependency edge in the architecture graph is backed by verifiable source-code evidence."
    p_e10_1.font.size = Pt(10.5)
    p_e10_1.font.color.rgb = COLOR_TEXT_DARK
    p_e10_1.font.name = FONT_BODY

    p_e10_2 = tf_e10.add_paragraph()
    p_e10_2.text = "•  Exact Code Locations: Selecting any relationship displays the exact source file path, line number range, and code snippet."
    p_e10_2.font.size = Pt(10.5)
    p_e10_2.font.color.rgb = COLOR_TEXT_DARK
    p_e10_2.font.name = FONT_BODY

    p_e10_3 = tf_e10.add_paragraph()
    p_e10_3.text = "•  Engineering Auditability: Ensures that all architecture insights can be independently verified against actual code without guessing."
    p_e10_3.font.size = Pt(10.5)
    p_e10_3.font.color.rgb = COLOR_TEXT_DARK
    p_e10_3.font.name = FONT_BODY

    add_footer(s10, 10)

    # =========================================================================
    # SLIDE 11: Testing and Results
    # =========================================================================
    s11 = prs.slides.add_slide(blank_layout)
    set_slide_background(s11)
    add_header(s11, "11 • EVALUATION", "Testing and Results", "Verification across multi-language benchmark repositories and automated test suites.")

    # High-Impact Numerical Stat Badges (inspired by reference video numbers)
    stat_w = Inches(3.75)
    stat_h = Inches(0.72)
    stat_y = Inches(1.70)
    badges_info = [
        (Inches(0.8), "8 / 8", "Boundary Tests Passed", "0 cross-package collisions · 0 false edges from comments"),
        (Inches(4.79), "3 / 3", "Polyglot Benchmarks Verified", "Java Spring Boot · Python FastAPI · TypeScript Express"),
        (Inches(8.78), "100%", "Verifiable Evidence Provenance", "All graph edges backed by exact source file paths & line numbers")
    ]
    for bx, b_val, b_title, b_sub in badges_info:
        add_card(s11, bx, stat_y, stat_w, stat_h, bg_color=COLOR_CARD_ACCENT, border_color=COLOR_BORDER_STRONG)
        # Left number badge
        tb_num = s11.shapes.add_textbox(bx + Inches(0.12), stat_y + Inches(0.08), Inches(1.1), Inches(0.56))
        tf_num = tb_num.text_frame
        tf_num.word_wrap = False
        tf_num.margin_left = tf_num.margin_top = tf_num.margin_right = tf_num.margin_bottom = 0
        p_num = tf_num.paragraphs[0]
        p_num.alignment = PP_ALIGN.CENTER
        p_num.text = b_val
        p_num.font.size = Pt(20)
        p_num.font.bold = True
        p_num.font.color.rgb = COLOR_NAVY
        p_num.font.name = FONT_TITLE

        # Right text
        tb_ntxt = s11.shapes.add_textbox(bx + Inches(1.25), stat_y + Inches(0.08), stat_w - Inches(1.35), Inches(0.56))
        tf_ntxt = tb_ntxt.text_frame
        tf_ntxt.word_wrap = True
        tf_ntxt.margin_left = tf_ntxt.margin_top = tf_ntxt.margin_right = tf_ntxt.margin_bottom = 0
        p_nth = tf_ntxt.paragraphs[0]
        p_nth.text = b_title
        p_nth.font.size = Pt(10.5)
        p_nth.font.bold = True
        p_nth.font.color.rgb = COLOR_PRIMARY_BLUE
        p_nth.font.name = FONT_BODY

        p_nts = tf_ntxt.add_paragraph()
        p_nts.text = b_sub
        p_nts.font.size = Pt(8.5)
        p_nts.font.color.rgb = COLOR_TEXT_MUTED
        p_nts.font.name = FONT_BODY

    # Left: Multi-Language Benchmark Repositories Card
    main_y = Inches(2.52)
    main_h = Inches(4.30)
    add_card(s11, Inches(0.8), main_y, Inches(6.6), main_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
    tb_bt = s11.shapes.add_textbox(Inches(1.0), main_y + Inches(0.15), Inches(6.2), Inches(0.3))
    tf_bt = tb_bt.text_frame
    tf_bt.word_wrap = True
    tf_bt.margin_left = tf_bt.margin_top = tf_bt.margin_right = tf_bt.margin_bottom = 0
    p_bth = tf_bt.paragraphs[0]
    p_bth.text = "MULTI-LANGUAGE BENCHMARK REPOSITORIES"
    p_bth.font.size = Pt(11)
    p_bth.font.bold = True
    p_bth.font.color.rgb = COLOR_TRACKER
    p_bth.font.name = FONT_BODY

    bench_table_shape = s11.shapes.add_table(4, 3, Inches(1.0), main_y + Inches(0.50), Inches(6.2), Inches(2.55))
    bt = bench_table_shape.table
    bt.columns[0].width = Inches(1.9)
    bt.columns[1].width = Inches(1.6)
    bt.columns[2].width = Inches(2.7)

    b_headers = ["Repository", "Language / Stack", "Extracted Relationships"]
    for c_idx, h_text in enumerate(b_headers):
        cell = bt.cell(0, c_idx)
        cell.fill.solid()
        cell.fill.fore_color.rgb = COLOR_PRIMARY_BLUE
        cell.margin_left = cell.margin_right = Inches(0.08)
        cell.margin_top = cell.margin_bottom = Inches(0.04)
        p = cell.text_frame.paragraphs[0]
        p.text = h_text
        p.font.size = Pt(10)
        p.font.bold = True
        p.font.color.rgb = COLOR_WHITE
        p.font.name = FONT_BODY

    benchmarks = [
        ("CurdJavaDemo", "Java / Spring Boot", "Controllers, Services, Repositories, Entities, and cross-layer calls"),
        ("AI-Customer-Feedback-Analyzer", "Python / FastAPI", "API routes, NLP workers, schemas, and inter-module helper calls"),
        ("nodejs_microservice", "TypeScript / Express", "Express routers, middleware chains, controller handlers, and models")
    ]

    for r_idx, (repo, stack, rels) in enumerate(benchmarks, start=1):
        bg = COLOR_WHITE if r_idx % 2 == 1 else COLOR_CARD_BG
        for c_idx, val in enumerate([repo, stack, rels]):
            cell = bt.cell(r_idx, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = bg
            cell.margin_left = cell.margin_right = Inches(0.08)
            cell.margin_top = cell.margin_bottom = Inches(0.04)
            p = cell.text_frame.paragraphs[0]
            p.text = val
            p.font.size = Pt(9)
            p.font.color.rgb = COLOR_TEXT_DARK
            p.font.name = FONT_BODY
            if c_idx == 0:
                p.font.bold = True

    tb_bnote = s11.shapes.add_textbox(Inches(1.0), main_y + Inches(3.20), Inches(6.2), Inches(0.95))
    tf_bnote = tb_bnote.text_frame
    tf_bnote.word_wrap = True
    tf_bnote.margin_left = tf_bnote.margin_top = tf_bnote.margin_right = tf_bnote.margin_bottom = 0
    p_bnt = tf_bnote.paragraphs[0]
    p_bnt.text = "Benchmark Outcome: All three target codebases successfully processed from raw ZIP to interactive graph with accurate layer hierarchy and zero parsing crashes."
    p_bnt.font.size = Pt(9.5)
    p_bnt.font.color.rgb = COLOR_TEXT_MUTED
    p_bnt.font.name = FONT_BODY

    # Right: Automated Test Suites
    add_card(s11, Inches(7.6), main_y, Inches(4.933), Inches(2.10), bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
    tb_tst = s11.shapes.add_textbox(Inches(7.85), main_y + Inches(0.12), Inches(4.433), Inches(1.85))
    tf_tst = tb_tst.text_frame
    tf_tst.word_wrap = True
    tf_tst.margin_left = tf_tst.margin_top = tf_tst.margin_right = tf_tst.margin_bottom = 0

    p_tsth = tf_tst.paragraphs[0]
    p_tsth.text = "AUTOMATED TEST SUITES EXECUTED"
    p_tsth.font.size = Pt(10.5)
    p_tsth.font.bold = True
    p_tsth.font.color.rgb = COLOR_PRIMARY_BLUE
    p_tsth.font.name = FONT_BODY

    test_suites = [
        ("Archive Ingestion Tests", "Verified valid ZIP extraction, directory structure creation, and corrupt archive rejection."),
        ("Multi-Language Parser Tests", "Unit tests verified symbol extraction across Java annotations, Python AST, and TS imports."),
        ("Graph Serialization Tests", "Validated canonical node/edge schema conformance and React Flow payload generation.")
    ]
    for ts_name, ts_desc in test_suites:
        p_ts = tf_tst.add_paragraph()
        p_ts.text = f"•  {ts_name}:  {ts_desc}"
        p_ts.font.size = Pt(9.5)
        p_ts.font.color.rgb = COLOR_TEXT_DARK
        p_ts.font.name = FONT_BODY

    # Right: Honesty Note
    add_card(s11, Inches(7.6), main_y + Inches(2.22), Inches(4.933), Inches(2.08), bg_color=COLOR_CARD_ACCENT, border_color=COLOR_BORDER_STRONG)
    tb_scp = s11.shapes.add_textbox(Inches(7.85), main_y + Inches(2.34), Inches(4.433), Inches(1.80))
    tf_scp = tb_scp.text_frame
    tf_scp.word_wrap = True
    tf_scp.margin_left = tf_scp.margin_top = tf_scp.margin_right = tf_scp.margin_bottom = 0

    p_scph = tf_scp.paragraphs[0]
    p_scph.text = "EVALUATION SCOPE & HONESTY NOTE"
    p_scph.font.size = Pt(10.5)
    p_scph.font.bold = True
    p_scph.font.color.rgb = COLOR_TRACKER
    p_scph.font.name = FONT_BODY

    p_scpt = tf_scp.add_paragraph()
    p_scpt.text = "• Current Evaluation: High precision demonstrated on structured application repositories with standard framework conventions.\n• Active Focus: Expanding parser capabilities to resolve dynamic reflection, runtime dependency injection, and external database queries in complex heterogeneous architectures."
    p_scpt.font.size = Pt(9.5)
    p_scpt.font.color.rgb = COLOR_TEXT_DARK
    p_scpt.font.name = FONT_BODY

    add_footer(s11, 11)

    # =========================================================================
    # SLIDE 12: Challenges and Solutions
    # =========================================================================
    s12 = prs.slides.add_slide(blank_layout)
    set_slide_background(s12)
    add_header(s12, "12 • ENGINEERING CHALLENGES", "Challenges and Solutions", "Key technical challenges encountered during Objective 1 implementation and their solutions.")

    ch_h = Inches(1.55)
    ch_gap = Inches(0.18)
    ch_top = Inches(1.75)
    ch_w = Inches(11.733)

    challenges = [
        ("01", "Cross-File Dependency & Symbol Resolution",
         "Classes or methods invoked across different source files often share identical names (e.g., generic 'Service' or 'Model'), making it difficult to distinguish which specific file is being called.",
         "Constructed a project-wide symbol index combining package namespaces, explicit import declarations, and file-relative path resolution to uniquely identify targets."),
        ("02", "Eliminating False Positive Relationships from Comments & Strings",
         "Naive regex scanning detected class and method names mentioned inside code comments, documentation blocks, or string literals as active architectural dependencies.",
         "Implemented pre-parsing lexical filtering that systematically strips block/line comments and quoted string literals before extracting relationship tokens."),
        ("03", "Visual Readability for Densely Connected Architectures",
         "Visualizing codebases with dozens of interconnected files created overlapping edges and tangled layouts that were difficult to interpret on the canvas.",
         "Organized nodes into semantic architecture layers (Controller → Service → Repository) and implemented edge deduplication to produce clean, readable architectural lanes.")
    ]

    for idx, (num, title, prob, sol) in enumerate(challenges):
        cy = ch_top + idx * (ch_h + ch_gap)
        add_card(s12, Inches(0.8), cy, ch_w, ch_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)

        b_shp = s12.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1.0), cy + Inches(0.2), Inches(0.55), Inches(0.55))
        b_shp.fill.solid()
        b_shp.fill.fore_color.rgb = COLOR_CARD_ACCENT
        b_shp.line.color.rgb = COLOR_BORDER_STRONG
        b_shp.line.width = Pt(1)
        tf_b = b_shp.text_frame
        tf_b.margin_left = tf_b.margin_top = tf_b.margin_right = tf_b.margin_bottom = 0
        p_b = tf_b.paragraphs[0]
        p_b.alignment = PP_ALIGN.CENTER
        p_b.text = num
        p_b.font.size = Pt(13)
        p_b.font.bold = True
        p_b.font.color.rgb = COLOR_PRIMARY_BLUE
        p_b.font.name = FONT_BODY

        tb_ct = s12.shapes.add_textbox(Inches(1.75), cy + Inches(0.15), Inches(10.5), Inches(0.35))
        tf_ct = tb_ct.text_frame
        tf_ct.word_wrap = True
        tf_ct.margin_left = tf_ct.margin_top = tf_ct.margin_right = tf_ct.margin_bottom = 0
        p_ct = tf_ct.paragraphs[0]
        p_ct.text = title
        p_ct.font.size = Pt(13)
        p_ct.font.bold = True
        p_ct.font.color.rgb = COLOR_NAVY
        p_ct.font.name = FONT_TITLE

        tb_cb = s12.shapes.add_textbox(Inches(1.75), cy + Inches(0.52), Inches(10.5), Inches(0.95))
        tf_cb = tb_cb.text_frame
        tf_cb.word_wrap = True
        tf_cb.margin_left = tf_cb.margin_top = tf_cb.margin_right = tf_cb.margin_bottom = 0

        p_prob = tf_cb.paragraphs[0]
        p_prob.text = f"•  The Challenge:  {prob}"
        p_prob.font.size = Pt(10.5)
        p_prob.font.color.rgb = COLOR_TEXT_MUTED
        p_prob.font.name = FONT_BODY

        p_sol = tf_cb.add_paragraph()
        p_sol.text = f"•  Implemented Solution:  {sol}"
        p_sol.font.size = Pt(10.5)
        p_sol.font.bold = True
        p_sol.font.color.rgb = COLOR_PRIMARY_BLUE
        p_sol.font.name = FONT_BODY

    add_footer(s12, 12)

    # =========================================================================
    # SLIDE 13: Current Progress and Future Work
    # =========================================================================
    s13 = prs.slides.add_slide(blank_layout)
    set_slide_background(s13)
    add_header(s13, "13 • STATUS & ROADMAP", "Current Progress and Future Work",
               "Project progression from planning to Objective 1 execution, and future development phases.")

    col_w = Inches(3.75)
    col_h = Inches(4.85)
    col_y = Inches(1.75)
    x1 = Inches(0.8)
    x2 = Inches(4.79)
    x3 = Inches(8.78)

    status_cols = [
        (x1, "COMPLETED (Objective 1)", COLOR_SUCCESS,
         [("Repository Ingestion", "Secure ZIP extraction and file inventory cataloging"),
          ("Static Parsers", "Dedicated analyzers for Java, Python, and TypeScript"),
          ("Symbol Resolution", "Global symbol registry and cross-file reference linking"),
          ("Graph Modeling", "Interactive React Flow canvas with semantic layers"),
          ("Verifiable Evidence", "Exact source file paths, line numbers, and snippets linked")]),
        (x2, "ONGOING (Refinement)", COLOR_TRACKER,
         [("Benchmark Expansion", "Testing across larger multi-module enterprise codebases"),
          ("Symbol Disambiguation", "Refining resolution for complex inheritance trees"),
          ("Performance Tuning", "Optimizing memory usage and parse speed for large ZIPs"),
          ("Usability Testing", "Gathering supervisor feedback on visual graph clarity"),
          ("Edge-Case Handling", "Extending parser grammar for dynamic framework patterns")]),
        (x3, "PLANNED (Future Reviews)", COLOR_PRIMARY_BLUE,
         [("Objective 2 (Review 2)", "Dependency risk metrics, centrality scoring, and SPOF detection"),
          ("Objective 3 (Review 3)", "Change propagation tracing and pre-deployment impact blast radius"),
          ("Objective 4 (Review 4)", "Decision support center, AI insights, and executive reports"),
          ("System Validation", "Empirical user evaluation on real-world pull requests"),
          ("Final Packaging", "Complete thesis documentation and platform deployment")])
    ]

    for cx, col_title, badge_color, items in status_cols:
        add_card(s13, cx, col_y, col_w, col_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
        tb_st = s13.shapes.add_textbox(cx + Inches(0.2), col_y + Inches(0.2), col_w - Inches(0.4), col_h - Inches(0.4))
        tf_st = tb_st.text_frame
        tf_st.word_wrap = True
        tf_st.margin_left = tf_st.margin_top = tf_st.margin_right = tf_st.margin_bottom = 0

        p_sth = tf_st.paragraphs[0]
        p_sth.text = col_title
        p_sth.font.size = Pt(12)
        p_sth.font.bold = True
        p_sth.font.color.rgb = badge_color
        p_sth.font.name = FONT_BODY

        for it_title, it_desc in items:
            p_it = tf_st.add_paragraph()
            p_it.text = f"•  {it_title}:"
            p_it.font.size = Pt(10.5)
            p_it.font.bold = True
            p_it.font.color.rgb = COLOR_NAVY
            p_it.font.name = FONT_BODY

            p_id = tf_st.add_paragraph()
            p_id.text = f"    {it_desc}"
            p_id.font.size = Pt(9.5)
            p_id.font.color.rgb = COLOR_TEXT_MUTED
            p_id.font.name = FONT_BODY

    add_footer(s13, 13)

    # =========================================================================
    # SLIDE 14: Conclusion
    # =========================================================================
    s14 = prs.slides.add_slide(blank_layout)
    set_slide_background(s14)
    add_header(s14, "14 • CONCLUSION", "Conclusion", "Summary of project achievements during the First Review phase and future directions.")

    card3_w = Inches(3.75)
    card3_h = Inches(2.2)
    card3_y = Inches(1.75)

    summary_cards = [
        (g_x1, "Objective 1 Implemented",
         "TraceIQ has successfully transitioned from conceptual planning to a working software implementation for automated architecture reconstruction."),
        (g_x2, "Verifiable Architecture Model",
         "Components and relationships are reliably extracted from source code and linked to verifiable proof down to exact file and line numbers."),
        (g_x3, "Foundation for Risk Analysis",
         "The reconstructed dependency graph establishes the essential structural foundation required for Objective 2 (Risk Analysis) and Objective 3 (Change Impact).")
    ]

    for cx, c_title, c_text in summary_cards:
        add_card(s14, cx, card3_y, card3_w, card3_h, bg_color=COLOR_CARD_BG, border_color=COLOR_BORDER)
        tb_sc = s14.shapes.add_textbox(cx + Inches(0.2), card3_y + Inches(0.2), card3_w - Inches(0.4), card3_h - Inches(0.4))
        tf_sc = tb_sc.text_frame
        tf_sc.word_wrap = True
        tf_sc.margin_left = tf_sc.margin_top = tf_sc.margin_right = tf_sc.margin_bottom = 0

        p_sct = tf_sc.paragraphs[0]
        p_sct.text = c_title
        p_sct.font.size = Pt(12)
        p_sct.font.bold = True
        p_sct.font.color.rgb = COLOR_PRIMARY_BLUE
        p_sct.font.name = FONT_TITLE

        p_scb = tf_sc.add_paragraph()
        p_scb.text = c_text
        p_scb.font.size = Pt(10.5)
        p_scb.font.color.rgb = COLOR_TEXT_DARK
        p_scb.font.name = FONT_BODY

    # Main Conclusion Box
    add_card(s14, Inches(0.8), Inches(4.2), Inches(11.733), Inches(1.5), bg_color=COLOR_CARD_ACCENT, border_color=COLOR_ACCENT_BLUE)
    tb_cbox = s14.shapes.add_textbox(Inches(1.1), Inches(4.35), Inches(11.133), Inches(1.2))
    tf_cbox = tb_cbox.text_frame
    tf_cbox.word_wrap = True
    tf_cbox.margin_left = tf_cbox.margin_top = tf_cbox.margin_right = tf_cbox.margin_bottom = 0

    p_cbh = tf_cbox.paragraphs[0]
    p_cbh.text = "SUMMARY STATEMENT"
    p_cbh.font.size = Pt(11.5)
    p_cbh.font.bold = True
    p_cbh.font.color.rgb = COLOR_PRIMARY_BLUE
    p_cbh.font.name = FONT_BODY

    p_cbb = tf_cbox.add_paragraph()
    p_cbb.text = "“TraceIQ has successfully progressed from initial project planning to the working implementation of Objective 1 (Automated Architecture Analysis). The platform reliably reconstructs component dependencies from multi-language source code with verifiable evidence. The next project phase will focus on Objective 2: Dependency and Risk Analysis.”"
    p_cbb.font.size = Pt(11.5)
    p_cbb.font.color.rgb = COLOR_NAVY
    p_cbb.font.name = FONT_TITLE

    # Signatures at bottom
    tb_sg1 = s14.shapes.add_textbox(Inches(6.8), Inches(6.05), Inches(2.7), Inches(0.75))
    tf_sg1 = tb_sg1.text_frame
    tf_sg1.word_wrap = True
    tf_sg1.margin_left = tf_sg1.margin_top = tf_sg1.margin_right = tf_sg1.margin_bottom = 0
    p_s1a = tf_sg1.paragraphs[0]
    p_s1a.text = "________________________"
    p_s1a.font.size = Pt(11)
    p_s1a.font.color.rgb = COLOR_BORDER_STRONG
    p_s1b = tf_sg1.add_paragraph()
    p_s1b.text = "Signature of Project Guide"
    p_s1b.font.size = Pt(11)
    p_s1b.font.bold = True
    p_s1b.font.color.rgb = COLOR_TEXT_MUTED
    p_s1b.font.name = FONT_BODY

    tb_sg2 = s14.shapes.add_textbox(Inches(9.8), Inches(6.05), Inches(2.7), Inches(0.75))
    tf_sg2 = tb_sg2.text_frame
    tf_sg2.word_wrap = True
    tf_sg2.margin_left = tf_sg2.margin_top = tf_sg2.margin_right = tf_sg2.margin_bottom = 0
    p_s2a = tf_sg2.paragraphs[0]
    p_s2a.text = "________________________"
    p_s2a.font.size = Pt(11)
    p_s2a.font.color.rgb = COLOR_BORDER_STRONG
    p_s2b = tf_sg2.add_paragraph()
    p_s2b.text = "Signature of Head of Dept."
    p_s2b.font.size = Pt(11)
    p_s2b.font.bold = True
    p_s2b.font.color.rgb = COLOR_TEXT_MUTED
    p_s2b.font.name = FONT_BODY

    add_footer(s14, 14)

    # =========================================================================
    # SLIDE 15: Thank You (Dedicated Final Slide)
    # =========================================================================
    s15 = prs.slides.add_slide(blank_layout)
    set_slide_background(s15)

    # Top review badge pill
    ty_pill_w = Inches(3.6)
    ty_pill_x = Inches((13.333 - 3.6) / 2)
    ty_pill = s15.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, ty_pill_x, Inches(1.15), ty_pill_w, Inches(0.30))
    ty_pill.fill.solid()
    ty_pill.fill.fore_color.rgb = COLOR_CARD_ACCENT
    ty_pill.line.color.rgb = COLOR_BORDER_STRONG
    ty_pill.line.width = Pt(0.75)
    tf_ty_b = ty_pill.text_frame
    tf_ty_b.word_wrap = False
    tf_ty_b.margin_left = tf_ty_b.margin_right = Inches(0.12)
    tf_ty_b.margin_top = tf_ty_b.margin_bottom = Inches(0.02)
    p_tyb = tf_ty_b.paragraphs[0]
    p_tyb.alignment = PP_ALIGN.CENTER
    p_tyb.text = "FIRST PROJECT REVIEW — OCTOBER 12–16, 2026"
    p_tyb.font.size = Pt(9.5)
    p_tyb.font.bold = True
    p_tyb.font.color.rgb = COLOR_ACCENT_BLUE
    p_tyb.font.name = FONT_BODY

    # Thank You Title
    tb_ty_t = s15.shapes.add_textbox(Inches(0.8), Inches(1.7), Inches(11.733), Inches(1.0))
    tf_ty_t = tb_ty_t.text_frame
    tf_ty_t.word_wrap = True
    tf_ty_t.margin_left = tf_ty_t.margin_top = tf_ty_t.margin_right = tf_ty_t.margin_bottom = 0
    p_tyt = tf_ty_t.paragraphs[0]
    p_tyt.alignment = PP_ALIGN.CENTER
    p_tyt.text = "THANK YOU"
    p_tyt.font.size = Pt(46)
    p_tyt.font.bold = True
    p_tyt.font.color.rgb = COLOR_NAVY
    p_tyt.font.name = FONT_TITLE

    # Project Title
    tb_ty_p = s15.shapes.add_textbox(Inches(0.8), Inches(2.75), Inches(11.733), Inches(0.5))
    tf_ty_p = tb_ty_p.text_frame
    tf_ty_p.word_wrap = True
    tf_ty_p.margin_left = tf_ty_p.margin_top = tf_ty_p.margin_right = tf_ty_p.margin_bottom = 0
    p_typ = tf_ty_p.paragraphs[0]
    p_typ.alignment = PP_ALIGN.CENTER
    p_typ.text = "TraceIQ"
    p_typ.font.size = Pt(26)
    p_typ.font.bold = True
    p_typ.font.color.rgb = COLOR_ACCENT_BLUE
    p_typ.font.name = FONT_TITLE

    # Project Subtitle
    tb_ty_s = s15.shapes.add_textbox(Inches(1.2), Inches(3.3), Inches(10.933), Inches(0.45))
    tf_ty_s = tb_ty_s.text_frame
    tf_ty_s.word_wrap = True
    tf_ty_s.margin_left = tf_ty_s.margin_top = tf_ty_s.margin_right = tf_ty_s.margin_bottom = 0
    p_tys = tf_ty_s.paragraphs[0]
    p_tys.alignment = PP_ALIGN.CENTER
    p_tys.text = "An AI-Powered Change Intelligence Platform for Software Dependency Analysis and Deployment Impact Prediction"
    p_tys.font.size = Pt(13)
    p_tys.font.color.rgb = COLOR_TEXT_MUTED
    p_tys.font.name = FONT_BODY

    # Discussion Box
    add_card(s15, Inches(3.2), Inches(4.1), Inches(6.933), Inches(1.4), bg_color=COLOR_CARD_ACCENT, border_color=COLOR_BORDER_STRONG)
    tb_qbox = s15.shapes.add_textbox(Inches(3.4), Inches(4.25), Inches(6.533), Inches(1.1))
    tf_qbox = tb_qbox.text_frame
    tf_qbox.word_wrap = True
    tf_qbox.margin_left = tf_qbox.margin_top = tf_qbox.margin_right = tf_qbox.margin_bottom = 0

    p_qh = tf_qbox.paragraphs[0]
    p_qh.alignment = PP_ALIGN.CENTER
    p_qh.text = "Questions & Discussion"
    p_qh.font.size = Pt(18)
    p_qh.font.bold = True
    p_qh.font.color.rgb = COLOR_NAVY
    p_qh.font.name = FONT_TITLE

    p_qd = tf_qbox.add_paragraph()
    p_qd.alignment = PP_ALIGN.CENTER
    p_qd.text = "We welcome questions, suggestions, and feedback from the review committee."
    p_qd.font.size = Pt(11.5)
    p_qd.font.color.rgb = COLOR_TEXT_MUTED
    p_qd.font.name = FONT_BODY

    # Team & College Details at bottom
    tb_ft = s15.shapes.add_textbox(Inches(1.2), Inches(5.8), Inches(10.933), Inches(0.8))
    tf_ft = tb_ft.text_frame
    tf_ft.word_wrap = True
    tf_ft.margin_left = tf_ft.margin_top = tf_ft.margin_right = tf_ft.margin_bottom = 0

    p_ft1 = tf_ft.paragraphs[0]
    p_ft1.alignment = PP_ALIGN.CENTER
    p_ft1.text = "Pasupuleti Himavarshini (23091A3416)   |   M. Pranay (23091A3428)   |   Kavireddy Venkat (23091A3451)"
    p_ft1.font.size = Pt(12)
    p_ft1.font.bold = True
    p_ft1.font.color.rgb = COLOR_NAVY
    p_ft1.font.name = FONT_BODY

    p_ft2 = tf_ft.add_paragraph()
    p_ft2.alignment = PP_ALIGN.CENTER
    p_ft2.text = "Department of Computer Science & Engineering and Business Systems\nRajeev Gandhi Memorial College of Engineering & Technology (Autonomous), Nandyal"
    p_ft2.font.size = Pt(11)
    p_ft2.font.color.rgb = COLOR_TEXT_MUTED
    p_ft2.font.name = FONT_BODY

    add_footer(s15, 15)

    # =========================================================================
    # Save Presentation
    # =========================================================================
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    prs.save(output_path)
    print(f"Successfully generated {len(prs.slides)}-slide presentation at: {output_path}")

if __name__ == "__main__":
    out_file = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "reports",
        "first-review",
        "TraceIQ_First_Review_Presentation.pptx"
    )
    build_presentation(out_file)
