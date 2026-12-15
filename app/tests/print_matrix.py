"""Друк у Chromium, експорт і повторне відкриття синтетичних документів."""
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree
from playwright.sync_api import sync_playwright
import fitz

ROOT = Path(__file__).resolve().parents[2]
WORD = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
CASES = [
    ('A4', 210, 297, 2, False, False),
    ('A4', 210, 297, 48, False, False),
    ('A4', 210, 297, 120, False, False),
    ('A4', 210, 297, 304, False, True),
    ('A5', 148, 210, 68, True, False),
    ('A6', 105, 148, 26, False, False),
    ('B5', 176, 250, 48, False, False),
    ('A3', 297, 420, 72, True, False),
    ('LETTER', 215.9, 279.4, 101, False, False),
    ('CUSTOM', 135.5, 245.5, 74, True, False),
]


def validate(path, size, count, numbered=False):
    with fitz.open(path) as pdf:
        markers = []
        for i, sheet in enumerate(pdf):
            width, height = sheet.rect.width, sheet.rect.height
            assert max(abs(mm * 72 / 25.4 - pt) for mm, pt in zip(size, (width, height))) < 1.6, (path, size, sheet.rect)
            text = sheet.get_text()
            assert text.strip(), (path, i, 'blank')
            assert not any(token in text for token in ['Zapisz', 'Kopia:', 'PROTOTYP','Narzędzia','Edytor tekstu']), (path, text[:40])
            if numbered:
                assert str(i+1) in sheet.get_text(clip=fitz.Rect(0,height-27,width,height)).split(), (path, i, 'number')
            markers += re.findall(r'R\d{4}', text)
            for x0,y0,x1,y1,word,*_ in sheet.get_text('words'):
                if word.startswith('R') and len(word)==5:
                    assert x0>24 and y0>24 and x1<width-24 and y1<height-21,(path,i,word,x0,y0,x1,y1)
        assert markers == [f'R{i:04}' for i in range(count)], (path, len(markers), count)
        assert 'Zażółć' in pdf[0].get_text() and 'Їжак' in pdf[0].get_text(),path
        return len(pdf)


def action(page, selector, target):
    with page.expect_download() as dl:
        page.locator(selector).click()
    dl.value.save_as(target)


def check(browser, out):
    errors=[]
    for idx,(key, w, h, count, landscape, long) in enumerate(CASES):
        page=browser.new_page(viewport={'width':390 if idx%2 else 1280,'height':844})
        page.set_default_timeout(12000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog',lambda dialog:dialog.accept())
        page.add_init_script('Object.defineProperty(window,"showSaveFilePicker",{value:undefined})')
        page.goto((ROOT/'mobile-print/index.html').as_uri())
        text=(' ' if long else '\n').join(f'R{i:04} Zażółć Їжак' for i in range(count))
        page.locator('.tiptap').focus()
        page.keyboard.insert_text(text)
        page.locator('#pageOpen').click()
        page.select_option('#pageSize',key)
        if key=='CUSTOM':
            page.fill('#pageCustomWidth',str(w).replace('.',','))
            page.fill('#pageCustomHeight',str(h))
        if landscape:
            page.select_option('#pageOrientation','landscape')
        if idx:
            page.check('#pageNumbers')
        page.click('#pagePreview')
        page.wait_for_selector('#previewDownload[href]')
        assert page.get_attribute('#previewDownload','href') == page.get_attribute('#previewLink','href')
        stem=f'{idx}-{key}'
        exported=out/(stem+'.pdf')
        action(page,'#previewDownload',exported)
        pdf_count=int(page.inner_text("#previewStatus").split()[-1])
        page.click('#previewClose')
        size=(h,w) if landscape else (w,h)
        direct=out/(stem+'-print.pdf')
        page.pdf(path=direct,prefer_css_page_size=True,print_background=True)
        a=validate(direct,size,count,bool(idx))
        b=validate(exported,size,count,bool(idx))
        assert b == pdf_count,(pdf_count,b)
        page.click('#save')
        page.click('#saveConfirm')
        word=out/(stem+'.docx')
        action(page,'#saveDownload',word)
        page.click('#saveCancel')
        with ZipFile(word) as z:
            xml=ElementTree.fromstring(z.read('word/document.xml'))
            dims=xml.find('.//'+WORD+'pgSz')
            assert all(abs(int(dims.attrib[WORD+k])-mm*1440/25.4)<1 for k,mm in zip(('w','h'),size))
            assert ('word/footer1.xml' in z.namelist()) == bool(idx)
            if idx:
                assert b'PAGE' in z.read('word/footer1.xml')
        page.set_input_files('#file',word)
        page.click('#replaceDiscard')
        page.wait_for_function('document.querySelector("#name").value === "'+stem+'"')
        assert re.findall(r'R\d{4}',page.inner_text('.tiptap')) == [f'R{i:04}' for i in range(count)]
        page.click('#pageOpen')
        assert page.input_value('#pageSize')==key
        assert page.input_value('#pageOrientation')==('landscape' if landscape else 'portrait')
        assert page.is_checked('#pageNumbers')==bool(idx)
        assert not errors,errors
        print(stem, size, count, 'markers', a, 'print pages', b,'PDF pages, DOCX OK',flush=True)
        page.close()
    verify_ink(browser,out)
    if shutil.which('soffice'):
        directory=out/'office'
        directory.mkdir()
        subprocess.run(['soffice','-env:UserInstallation='+(out/'profile').as_uri(),'--headless','--convert-to','pdf','--outdir',str(directory),*map(str,sorted(out.glob('*.docx')))],check=True,timeout=100,stdout=subprocess.PIPE)
        for idx,(key,w,h,count,landscape,_) in enumerate(CASES):
            validate(directory/f'{idx}-{key}.pdf',(h,w) if landscape else (w,h),count,bool(idx))
        print('LibreOffice DOCX → PDF OK',len(CASES))
    else:
        print('SKIP LibreOffice')



def verify_ink(browser,out):
    page=browser.new_page()
    page.add_init_script('Object.defineProperty(window,"showSaveFilePicker",{value:undefined})')
    page.goto((ROOT/'mobile-print/index.html').as_uri())
    page.locator('.tiptap').focus()
    page.click('#color')
    page.click('#color-palette [data-choice="#ffffff"]')
    page.keyboard.insert_text('PAPER')
    page.click('#color')
    page.click('#color-palette [data-choice="#1855ba"]')
    page.keyboard.insert_text(' BLUE')
    assert page.inner_text('.tiptap').strip()=='PAPER BLUE'
    original=page.inner_html('.tiptap')
    for enabled in (False,True):
        page.click('#pageOpen')
        page.locator('#pageContrast').set_checked(enabled)
        page.click('#pagePreview')
        target=out/'ink.pdf'
        action(page,'#previewDownload',target)
        page.click('#previewClose')
        direct=out/'ink-print.pdf'
        page.pdf(path=direct,prefer_css_page_size=True,print_background=True)
        for file in [target,direct]:
            with fitz.open(file) as pdf:
                colors={span['text'].strip():span['color'] for block in pdf[0].get_text('dict')['blocks'] for line in block.get('lines',[]) for span in line['spans']}
                assert colors['PAPER']==(0x202124 if enabled else 0xffffff),(file,enabled,colors)
                assert colors['BLUE']==0x1855ba,(file,enabled,colors)
        assert page.inner_html('.tiptap')==original
    page.click('#save')
    page.click('#saveConfirm')
    word=out/'ink-check.docx'
    action(page,'#saveDownload',word)
    with ZipFile(word) as z:
        xml=z.read('word/document.xml')
        assert b'FFFFFF' in xml and b'1855BA' in xml
    word.unlink()
    page.close()
    print('PASS Mixed ink, off/on, PDF and print. DOCX colors retained.')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        try:
            print('Chromium',browser.version)
            check(browser,Path(tmp))
        finally:
            browser.close()
