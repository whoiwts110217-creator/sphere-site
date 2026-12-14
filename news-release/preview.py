"""Free hosting verification mode: no registration or payment, no durable storage promise."""
import os, threading
from pathlib import Path
os.environ.setdefault('BASE_URL',os.environ.get('RENDER_EXTERNAL_URL','http://127.0.0.1:8080'))
os.environ.pop('STRIPE_SECRET_KEY',None)
os.environ.pop('STRIPE_PRICE_ID',None)
import news

class PreviewHandler(news.Handler):
    def page(self,body,status=200):
        super().page('<p class="panel"><strong>Public verification release.</strong> Actual source retrieval; hosting may sleep and its database may reset. Paid accounts and registration are disabled. Not an independently verified general news publication.</p>'+body,status)
    def do_GET(self):
        from urllib.parse import urlparse
        if urlparse(self.path).path in ('/account','/members'):
            return self.page('<h2>Subscriptions not open yet</h2><p>The planned subscription is $1 per month. Registration and payments will open only after persistent hosting and billing are verified.</p>',503)
        super().do_GET()
    def do_POST(self):
        self.page('<p>Account changes and payments are disabled during public verification.</p>',403)

if __name__=='__main__':
    news.init()
    threading.Thread(target=news.worker,daemon=True).start()
    print('Caveman Focus News free verification release at '+news.BASE,flush=True)
    news.ThreadingHTTPServer(('0.0.0.0',news.PORT),PreviewHandler).serve_forever()
