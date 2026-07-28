import pdfplumber
import re
def ext(path):
    text=""
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            text+= page.extract_text()+"\n"  
    lines=text.split("\n")
    #-------keyword search--------
    bill_no=[]
    store_id=[]
    bill_am=[]
    inv_bill={}
    for j in lines :
        inv_match = re.search(r"Invoice No.\s*:\s*(\S+)", j, re.IGNORECASE)
        if inv_match:
            m1=inv_match.group(1)
        id_match = re.search(r"Ret. Code.\s*:\s*(\S+)", j, re.IGNORECASE)
        if id_match and m1 :
            n1=id_match.group(1)
            if m1 not in inv_bill:
                inv_bill[m1]=n1
        am_match = re.search(r"Net Amount Payable\s*:?\s*(\d+\.?\d*)", j, re.IGNORECASE)
        if am_match:
            l1=am_match.group(1)
            if l1 not in store_id  :
                bill_am.append(am_match.group(1))
    for (k,v),am in zip(inv_bill.items(),bill_am):
        print(f"store ID = {v}\nbill no  = {k} \namount = {am}")

data = ext(r"C:\ALL PROJECT\vs code py\login\template\BUS STAND ROUTE 31.pdf")
