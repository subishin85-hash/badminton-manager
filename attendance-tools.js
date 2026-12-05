(function(root){
    const ages=['10대 이하','20대','30대','40대','50대','60대','70대 이상'];
    const grades=['A','B','C','D','E','초심'];
    function profile(value){
        const p={name:String(value.name || '').trim(),ageGroup:value.ageGroup,gender:value.gender,grade:value.grade};
        if(!p.name || p.name.length>40 || !ages.includes(p.ageGroup) || !['남','여'].includes(p.gender) || !grades.includes(p.grade))
            throw new Error('이름·나이대·성별·급수를 모두 확인해주세요.');
        return p;
    }
    // IDs are authoritative after a manager confirms the first link. Names are only suggestions.
    function candidates(members,request,link){
        return members.map((member,index)=>({member,index})).filter(({member})=>
            link?.memberId ? member.id===link.memberId : member.name===request.profile.name);
    }
    const api={ages,grades,profile,candidates};root.BadmintonAttendance=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
