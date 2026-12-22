#include <node_api.h>
#include <stdlib.h>
#include <string.h>
extern char *tf_review(const unsigned char *, size_t);
extern void tf_review_free(char *);
static napi_value dispatch(napi_env env, napi_callback_info info) {
    napi_value input, output;
    size_t argc=1, len=0, read=0;
    if(napi_get_cb_info(env,info,&argc,&input,NULL,NULL)!=napi_ok || argc!=1 ||
       napi_get_value_string_utf8(env,input,NULL,0,&len)!=napi_ok || len>16*1024*1024)
        goto fail;
    char *buf=malloc(len+1);
    if(!buf) goto fail;
    if(napi_get_value_string_utf8(env,input,buf,len+1,&read)!=napi_ok || read!=len){
        free(buf); goto fail;
    }
    char *result=tf_review((unsigned char*)buf,len);
    free(buf);
    if(!result)goto fail;
    napi_status status=napi_create_string_utf8(env,result,NAPI_AUTO_LENGTH,&output);
    tf_review_free(result);
    if(status==napi_ok)return output;
fail:
    napi_throw_error(env,"REVIEW_ABI","Review request failed");
    return NULL;
}
NAPI_MODULE_INIT(){
    napi_value fn;
    if(napi_create_function(env,"review",NAPI_AUTO_LENGTH,dispatch,NULL,&fn)!=napi_ok)return NULL;
    return fn;
}
