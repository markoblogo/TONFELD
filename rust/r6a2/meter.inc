-(double)meterLevel {
    if(!mp||!loaded||stopped)return -1;
    char *raw=mpv_get_property_string(mp,"af-metadata/tfmeter/by-key/lavfi.astats.Overall.RMS_level");
    if(!raw)return -1;
    double db=strtod(raw,NULL);mpv_free(raw);
    return isfinite(db)?fmax(0,fmin(1,(db+60)/60)):0;
}
double tfMeter(void){return [active meterLevel];}
-(NSDictionary*)externalCaption:(NSInteger)ident{
    for(NSDictionary *item in captions)if([item[@"id"] integerValue]==ident)return item;
    return nil;
}
NSDictionary *tfCaption(NSInteger ident){return [active externalCaption:ident];}
