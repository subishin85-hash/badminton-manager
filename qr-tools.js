(function(root){
    // Local previews must never produce a QR pointing at the developer's localhost.
    const publishedBase='https://subishin85-hash.github.io/badminton-manager/';
    function shareInfo(href,id){
        if(!/^[a-z0-9][a-z0-9-]{1,39}$/.test(id))throw new Error('클럽 주소를 확인해주세요.');
        const current=new URL(href);
        const preview=current.protocol!=='https:' || ['localhost','127.0.0.1','[::1]'].includes(current.hostname);
        const url=new URL('join.html',preview?publishedBase:current);
        url.username='';url.password='';url.search='';url.hash='';url.searchParams.set('club',id);
        return {url:url.href,preview};
    }
    function qrCanvas(text,minimumSize=900){
        const generator=root.qrcode || (typeof require==='function'?require('./vendor/qrcode-generator-1.4.4.js'):null);
        if(!generator)throw new Error('QR 생성 도구를 불러오지 못했습니다. 새로고침해주세요.');
        const qr=generator(0,'M');qr.addData(text,'Byte');qr.make();
        const count=qr.getModuleCount(), margin=4, cell=Math.ceil(minimumSize/(count+margin*2));
        const canvas=document.createElement('canvas');canvas.width=canvas.height=(count+margin*2)*cell;
        const ctx=canvas.getContext('2d');if(!ctx)throw new Error('이 브라우저에서 QR을 표시하지 못했습니다. 신청 주소를 공유해주세요.');
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000';
        for(let row=0;row<count;row++)for(let col=0;col<count;col++)if(qr.isDark(row,col))ctx.fillRect((col+margin)*cell,(row+margin)*cell,cell,cell);
        return canvas;
    }
    function wrap(ctx,text,maxWidth){
        const lines=[];let line='';
        for(const char of text){if(line && ctx.measureText(line+char).width>maxWidth){lines.push(line);line='';}line+=char;}
        if(line)lines.push(line);return lines;
    }
    function poster(name,url){
        const qr=qrCanvas(url),canvas=document.createElement('canvas');canvas.width=1200;
        const ctx=canvas.getContext('2d');ctx.font='bold 56px sans-serif';
        const title=wrap(ctx,name,1000);ctx.font='24px sans-serif';const address=wrap(ctx,url,1000);
        canvas.height=420+title.length*72+qr.height+address.length*36;
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#152f48';ctx.textAlign='center';
        ctx.font='bold 56px sans-serif';let y=100;
        for(const line of title){ctx.fillText(line,600,y);y+=72;}
        ctx.font='bold 44px sans-serif';ctx.fillText('오늘 운동 참석 신청',600,y+20);y+=90;
        ctx.font='30px sans-serif';ctx.fillText('휴대폰 카메라로 QR을 찍어주세요',600,y);y+=40;
        ctx.drawImage(qr,(1200-qr.width)/2,y);y+=qr.height+50;
        ctx.font='24px sans-serif';for(const line of address){ctx.fillText(line,600,y);y+=36;}
        ctx.font='28px sans-serif';ctx.fillText('처음에는 정보 입력 · 다음부터는 오늘 참석',600,y+35);
        return canvas;
    }
    const api={shareInfo,qrCanvas,poster};root.BadmintonQr=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
